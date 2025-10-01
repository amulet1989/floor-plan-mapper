document.addEventListener('DOMContentLoaded', () => {
    // Referencias a elementos de la UI
    const ui = {
        projectNameInput: document.getElementById('projectNameInput'),
        createProjectBtn: document.getElementById('createProjectBtn'),
        projectSelector: document.getElementById('projectSelector'),
        currentProjectTitle: document.getElementById('currentProjectTitle'),
        floorplanUpload: document.getElementById('floorplanUpload'),
        cameraNameInput: document.getElementById('cameraNameInput'),
        cameraUpload: document.getElementById('cameraUpload'),
        cameraSelector: document.getElementById('cameraSelector'),
        floorplanCanvas: document.getElementById('floorplanCanvas'),
        cameraCanvas: document.getElementById('cameraCanvas'),
        modeIndicator: document.getElementById('modeIndicator'),
        toggleModeBtn: document.getElementById('toggleModeBtn'),
        saveHomographyBtn: document.getElementById('saveHomographyBtn'),
        clearFloorplanBtn: document.getElementById('clearFloorplanBtn'),
        clearCameraBtn: document.getElementById('clearCameraBtn'),
    };

    const floorplanCtx = ui.floorplanCanvas.getContext('2d');
    const cameraCtx = ui.cameraCanvas.getContext('2d');
    let floorplanImage = new Image();
    let cameraImage = new Image();

    // Estado global de la aplicación
    let state = {
        projectName: null,
        homographies: {},
        mode: 'mapping', // 'mapping' o 'testing'
        activeCamera: null,
        floorplanPoints: [],
        cameraPoints: [],
        testPoints: [],
        draggingPoint: { canvas: null, index: -1 },
        pointRadius: 6,
    };

    // --- CORRECCIÓN DE PRECISIÓN DEL CURSOR ---
    function getMousePos(canvas, evt) {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        return {
            x: (evt.clientX - rect.left) * scaleX,
            y: (evt.clientY - rect.top) * scaleY,
        };
    }

    // --- LÓGICA DE DIBUJO EN CANVAS ---
    function drawOnCanvas() {
        // Limpiar y dibujar imágenes base
        floorplanCtx.clearRect(0, 0, ui.floorplanCanvas.width, ui.floorplanCanvas.height);
        if (floorplanImage.src) floorplanCtx.drawImage(floorplanImage, 0, 0, ui.floorplanCanvas.width, ui.floorplanCanvas.height);
        
        cameraCtx.clearRect(0, 0, ui.cameraCanvas.width, ui.cameraCanvas.height);
        if (cameraImage.src) cameraCtx.drawImage(cameraImage, 0, 0, ui.cameraCanvas.width, ui.cameraCanvas.height);

        // Dibujar polígonos de mapeo y prueba
        drawPolygon(floorplanCtx, state.floorplanPoints, '#FF4136'); // Red
        drawPolygon(cameraCtx, state.cameraPoints, '#FF4136');
        drawPolygon(cameraCtx, state.testPoints, '#2ECC40'); // Green
        
        // Si hay puntos de prueba transformados, dibujarlos en el plano
        if (state.transformedTestPoints) {
            drawPolygon(floorplanCtx, state.transformedTestPoints, '#2ECC40');
        }
    }

    function drawPolygon(ctx, points, color) {
        if (!points || points.length === 0) return;
        
        // Dibujar líneas
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i++) {
            ctx.lineTo(points[i][0], points[i][1]);
        }
        ctx.stroke();

        // Dibujar puntos y números
        points.forEach((p, i) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(p[0], p[1], state.pointRadius, 0, 2 * Math.PI);
            ctx.fill();

            ctx.fillStyle = 'white';
            ctx.font = '10px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(i + 1, p[0], p[1]);
        });
    }

    function setupCanvas(canvas, img) {
        const aspectRatio = img.naturalWidth / img.naturalHeight;
        const maxWidth = canvas.parentElement.clientWidth * 0.95;
        canvas.width = maxWidth;
        canvas.height = maxWidth / aspectRatio;
        drawOnCanvas();
    }

    // --- GESTIÓN DE EVENTOS DEL RATÓN PARA DIBUJAR Y EDITAR ---
    function handleMouseDown(e) {
        const canvas = e.target;
        const pos = getMousePos(canvas, e);
        const points = (canvas.id === 'floorplanCanvas') ? state.floorplanPoints : (state.mode === 'mapping' ? state.cameraPoints : state.testPoints);
        
        // Click derecho: borrar el último punto
        if (e.button === 2) {
            e.preventDefault();
            points.pop();
            if (state.mode === 'testing') transformTestPoints();
            drawOnCanvas();
            return;
        }

        // Click izquierdo: Añadir o iniciar arrastre
        if (e.button === 0) {
            // Verificar si se está haciendo click en un punto existente para arrastrarlo
            for (let i = points.length - 1; i >= 0; i--) {
                const p = points[i];
                const dx = p[0] - pos.x;
                const dy = p[1] - pos.y;
                if (dx * dx + dy * dy < state.pointRadius * state.pointRadius) {
                    state.draggingPoint = { canvas: canvas.id, index: i };
                    return;
                }
            }
            // Si no se hizo click en un punto, añadir uno nuevo
            points.push([pos.x, pos.y]);
            if (state.mode === 'testing') transformTestPoints();
            drawOnCanvas();
        }
    }

    function handleMouseMove(e) {
        if (state.draggingPoint.index === -1) return;
        const canvas = (state.draggingPoint.canvas === 'floorplanCanvas') ? ui.floorplanCanvas : ui.cameraCanvas;
        const pos = getMousePos(canvas, e);
        const points = (canvas.id === 'floorplanCanvas') ? state.floorplanPoints : (state.mode === 'mapping' ? state.cameraPoints : state.testPoints);
        
        points[state.draggingPoint.index] = [pos.x, pos.y];
        if (state.mode === 'testing') transformTestPoints();
        drawOnCanvas();
    }

    function handleMouseUp() {
        state.draggingPoint = { canvas: null, index: -1 };
    }
    
    // --- LÓGICA DE LA APLICACIÓN Y LLAMADAS A LA API ---

    async function listProjects() {
        const response = await fetch('/api/projects');
        const projects = await response.json();
        ui.projectSelector.innerHTML = '<option value="">-- Cargar Proyecto Existente --</option>';
        projects.forEach(p => {
            const option = new Option(p, p);
            ui.projectSelector.add(option);
        });
    }

    async function loadProject(projectName) {
        state.projectName = projectName;
        const response = await fetch(`/api/project/${projectName}`);
        const data = await response.json();
        
        ui.currentProjectTitle.textContent = `Proyecto: ${projectName}`;
        state.homographies = data.homographies;
        
        // Habilitar controles
        ui.floorplanUpload.disabled = false;
        ui.cameraSelector.disabled = false;
        ui.cameraNameInput.disabled = false;
        ui.cameraUpload.disabled = false;

        // Cargar plano
        if (data.floorplan_url) {
            floorplanImage.src = data.floorplan_url;
            floorplanImage.onload = () => setupCanvas(ui.floorplanCanvas, floorplanImage);
        }

        // Poblar selector de cámaras
        ui.cameraSelector.innerHTML = '<option value="">-- Seleccionar Cámara --</option>';
        data.cameras.forEach(cam => {
            const option = new Option(cam.name, cam.name);
            // ----------- LA CORRECCIÓN ESTÁ AQUÍ -----------
            option.dataset.url = cam.url; // Se añade la URL al 'dataset' del elemento
            // ---------------------------------------------
            ui.cameraSelector.add(option);
        });
        
        // Limpiar estado anterior
        resetPoints();
        cameraImage.src = '';
        drawOnCanvas();
    }
    
    function loadCamera(cameraName) {
        state.activeCamera = cameraName;
        const cameraData = state.homographies[cameraName];
        
        // Cargar puntos de mapeo si existen
        if (cameraData && cameraData.mapping_points) {
            state.cameraPoints = cameraData.mapping_points.camera;
            state.floorplanPoints = cameraData.mapping_points.floorplan;
        } else {
            resetPoints(false); // No limpiar los puntos del plano
        }
        
        // Cargar imagen de la cámara
        const selectedOption = Array.from(ui.cameraSelector.options).find(opt => opt.value === cameraName);
        if (selectedOption && selectedOption.dataset.url) { // Se verifica que la URL exista
            cameraImage.src = selectedOption.dataset.url;
            cameraImage.onload = () => setupCanvas(ui.cameraCanvas, cameraImage);
        }
        
        ui.toggleModeBtn.disabled = false;
        ui.saveHomographyBtn.disabled = false;
        ui.clearFloorplanBtn.disabled = false;
        ui.clearCameraBtn.disabled = false;
        drawOnCanvas();
    }

    async function uploadImage(event, type) {
        const file = event.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('file', file);
        formData.append('type', type);
        
        if (type === 'camera') {
            const cameraName = ui.cameraNameInput.value;
            if (!cameraName) {
                alert('Por favor, introduce un nombre para la cámara.');
                return;
            }
            formData.append('camera_name', cameraName);
        }

        const response = await fetch(`/api/project/${state.projectName}/upload`, { method: 'POST', body: formData });
        if(response.ok) {
            alert('Imagen subida con éxito.');
            ui.cameraNameInput.value = ''; // Limpiar el campo de nombre de cámara
            loadProject(state.projectName); // Recargar el proyecto para ver la nueva imagen
        } else {
            alert('Error al subir la imagen.');
        }
    }

    async function saveHomography() {
        if (state.floorplanPoints.length !== state.cameraPoints.length || state.floorplanPoints.length < 4) {
            alert('Debes seleccionar el mismo número de puntos (mínimo 4) en ambas imágenes.');
            return;
        }
        await fetch(`/api/project/${state.projectName}/homography`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                camera_name: state.activeCamera,
                camera_points: state.cameraPoints,
                floorplan_points: state.floorplanPoints,
            }),
        });
        alert('Homografía guardada con éxito.');
        loadProject(state.projectName); // Recargar para actualizar los datos
    }

    async function transformTestPoints() {
        if (!state.activeCamera || state.testPoints.length === 0) {
            state.transformedTestPoints = [];
            drawOnCanvas();
            return;
        };

        const response = await fetch(`/api/project/${state.projectName}/transform_points`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ camera_name: state.activeCamera, test_points: state.testPoints }),
        });
        const data = await response.json();
        state.transformedTestPoints = data.transformed_points;
        drawOnCanvas();
    }
    
    function resetPoints(clearFloorplan = true) {
        if (clearFloorplan) state.floorplanPoints = [];
        state.cameraPoints = [];
        state.testPoints = [];
        state.transformedTestPoints = [];
    }

    // --- INICIALIZACIÓN Y BINDING DE EVENTOS ---
    function init() {
        listProjects();

        // Proyectos
        ui.createProjectBtn.addEventListener('click', async () => {
            const projectName = ui.projectNameInput.value;
            if (!projectName) {
                alert('Por favor, introduce un nombre para el proyecto.');
                return;
            }
            const response = await fetch('/api/project', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ project_name: projectName }),
            });
            if (response.ok) {
                 ui.projectNameInput.value = '';
                listProjects();
            } else {
                const error = await response.json();
                alert(`Error: ${error.error}`);
            }
        });
        ui.projectSelector.addEventListener('change', (e) => {
            if (e.target.value) loadProject(e.target.value);
        });
        
        // Cámaras
        ui.cameraSelector.addEventListener('change', (e) => {
            if (e.target.value) loadCamera(e.target.value);
        });

        // Uploads
        ui.floorplanUpload.addEventListener('change', (e) => uploadImage(e, 'floorplan'));
        ui.cameraUpload.addEventListener('change', (e) => uploadImage(e, 'camera'));
        
        // Acciones
        ui.saveHomographyBtn.addEventListener('click', saveHomography);
        ui.toggleModeBtn.addEventListener('click', () => {
            state.mode = (state.mode === 'mapping') ? 'testing' : 'mapping';
            ui.modeIndicator.textContent = state.mode === 'mapping' ? 'Mapeo (Click: Añadir, Click Derecho: Borrar último, Arrastrar: Mover)' : 'Prueba (Click: Añadir, Click Derecho: Borrar último, Arrastrar: Mover)';
            drawOnCanvas();
        });
        
        // Limpieza de Puntos
        ui.clearFloorplanBtn.addEventListener('click', () => { state.floorplanPoints = []; drawOnCanvas(); });
        ui.clearCameraBtn.addEventListener('click', () => { 
            if (state.mode === 'mapping') state.cameraPoints = [];
            else state.testPoints = [];
            state.transformedTestPoints = [];
            drawOnCanvas(); 
        });

        // Eventos del Canvas
        [ui.floorplanCanvas, ui.cameraCanvas].forEach(canvas => {
            canvas.addEventListener('mousedown', handleMouseDown);
            canvas.addEventListener('contextmenu', e => e.preventDefault());
        });
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
    }
    
    init();
});