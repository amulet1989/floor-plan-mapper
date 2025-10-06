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
        mode: 'mapping',
        activeCamera: null,
        floorplanPoints: [],
        cameraPoints: [],
        testPoints: [],
        draggingPoint: { canvas: null, index: -1 },
        pointRadius: 6,
    };

    // --- NUEVAS FUNCIONES DE CONVERSIÓN DE COORDENADAS ---
    // Convierte coordenadas del canvas (pantalla) al espacio de la imagen original
    function canvasToImageCoords(pos, canvas, image) {
        if (!image.naturalWidth) return null; // Evitar división por cero si la imagen no ha cargado
        const imageX = pos.x * (image.naturalWidth / canvas.width);
        const imageY = pos.y * (image.naturalHeight / canvas.height);
        return { x: imageX, y: imageY };
    }

    // Convierte coordenadas de la imagen original al espacio del canvas (pantalla)
    function imageToCanvasCoords(pos, canvas, image) {
        if (!image.naturalWidth) return null;
        const canvasX = pos[0] * (canvas.width / image.naturalWidth);
        const canvasY = pos[1] * (canvas.height / image.naturalHeight);
        return { x: canvasX, y: canvasY };
    }

    // Obtiene la posición del ratón en el canvas (sin cambios)
    function getMousePos(canvas, evt) {
        const rect = canvas.getBoundingClientRect();
        return {
            x: (evt.clientX - rect.left) * (canvas.width / rect.width),
            y: (evt.clientY - rect.top) * (canvas.height / rect.height),
        };
    }

    // --- LÓGICA DE DIBUJO EN CANVAS (ACTUALIZADA) ---
    function drawOnCanvas() {
        floorplanCtx.clearRect(0, 0, ui.floorplanCanvas.width, ui.floorplanCanvas.height);
        if (floorplanImage.src) floorplanCtx.drawImage(floorplanImage, 0, 0, ui.floorplanCanvas.width, ui.floorplanCanvas.height);
        
        cameraCtx.clearRect(0, 0, ui.cameraCanvas.width, ui.cameraCanvas.height);
        if (cameraImage.src) cameraCtx.drawImage(cameraImage, 0, 0, ui.cameraCanvas.width, ui.cameraCanvas.height);

        // Se pasan las imágenes correspondientes para la conversión de coordenadas
        drawPolygon(floorplanCtx, state.floorplanPoints, floorplanImage, '#FF4136');
        drawPolygon(cameraCtx, state.cameraPoints, cameraImage, '#FF4136');
        drawPolygon(cameraCtx, state.testPoints, cameraImage, '#2ECC40');
        
        if (state.transformedTestPoints) {
            drawPolygon(floorplanCtx, state.transformedTestPoints, floorplanImage, '#2ECC40');
        }
    }

    function drawPolygon(ctx, points, image, color) {
        if (!points || points.length === 0 || !image.src) return;
        
        const canvasPoints = points.map(p => imageToCanvasCoords(p, ctx.canvas, image));
        if (canvasPoints.some(p => p === null)) return; // No dibujar si alguna conversión falla

        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(canvasPoints[0].x, canvasPoints[0].y);
        for (let i = 1; i < canvasPoints.length; i++) {
            ctx.lineTo(canvasPoints[i].x, canvasPoints[i].y);
        }
        ctx.stroke();

        canvasPoints.forEach((p, i) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, state.pointRadius, 0, 2 * Math.PI);
            ctx.fill();
            ctx.fillStyle = 'white';
            ctx.font = '10px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(i + 1, p.x, p.y);
        });
    }
    
    // El tamaño del canvas se sigue ajustando al layout, pero el dibujo se adapta
    function setupCanvas(canvas, img) {
        const aspectRatio = img.naturalWidth / img.naturalHeight;
        const maxWidth = canvas.parentElement.clientWidth * 0.95;
        canvas.width = maxWidth;
        canvas.height = maxWidth / aspectRatio;
        drawOnCanvas();
    }

    // --- GESTIÓN DE EVENTOS DEL RATÓN (ACTUALIZADA) ---
    function handleMouseDown(e) {
        const canvas = e.target;
        const image = (canvas.id === 'floorplanCanvas') ? floorplanImage : cameraImage;
        if (!image.src) return;

        const canvasPos = getMousePos(canvas, e);
        const points = (canvas.id === 'floorplanCanvas') ? state.floorplanPoints : (state.mode === 'mapping' ? state.cameraPoints : state.testPoints);
        
        if (e.button === 2) {
            e.preventDefault();
            points.pop();
            if (state.mode === 'testing') transformTestPoints();
            drawOnCanvas();
            return;
        }

        if (e.button === 0) {
            // Se convierten los puntos guardados (imagen) a coords de canvas para la detección
            const canvasPoints = points.map(p => imageToCanvasCoords(p, canvas, image));
            for (let i = canvasPoints.length - 1; i >= 0; i--) {
                const p = canvasPoints[i];
                const dx = p.x - canvasPos.x;
                const dy = p.y - canvasPos.y;
                if (dx * dx + dy * dy < (state.pointRadius + 2) * (state.pointRadius + 2)) {
                    state.draggingPoint = { canvas: canvas.id, index: i };
                    return;
                }
            }
            
            // Se convierte la posición del clic a coords de imagen antes de guardarlo
            const imagePos = canvasToImageCoords(canvasPos, canvas, image);
            points.push([imagePos.x, imagePos.y]);

            if (state.mode === 'testing') transformTestPoints();
            drawOnCanvas();
        }
    }

    function handleMouseMove(e) {
        if (state.draggingPoint.index === -1) return;
        const canvas = (state.draggingPoint.canvas === 'floorplanCanvas') ? ui.floorplanCanvas : ui.cameraCanvas;
        const image = (canvas.id === 'floorplanCanvas') ? floorplanImage : cameraImage;
        
        const canvasPos = getMousePos(canvas, e);
        const imagePos = canvasToImageCoords(canvasPos, canvas, image);

        const points = (canvas.id === 'floorplanCanvas') ? state.floorplanPoints : (state.mode === 'mapping' ? state.cameraPoints : state.testPoints);
        
        // Se actualiza el punto en el array de estado con las coordenadas de la IMAGEN
        points[state.draggingPoint.index] = [imagePos.x, imagePos.y];
        
        if (state.mode === 'testing') transformTestPoints();
        drawOnCanvas();
    }

    function handleMouseUp() {
        state.draggingPoint = { canvas: null, index: -1 };
    }
    
    // --- LÓGICA DE LA APLICACIÓN Y LLAMADAS A LA API (SIN CAMBIOS) ---
    // ... (El resto del archivo desde "async function listProjects()" hasta el final no cambia)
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
        
        ui.floorplanUpload.disabled = false;
        ui.cameraSelector.disabled = false;
        ui.cameraNameInput.disabled = false;
        ui.cameraUpload.disabled = false;

        resetPoints();
        cameraImage.src = '';
        
        if (data.floorplan_url) {
            floorplanImage.src = data.floorplan_url;
            floorplanImage.onload = () => setupCanvas(ui.floorplanCanvas, floorplanImage);
        } else {
             drawOnCanvas();
        }

        ui.cameraSelector.innerHTML = '<option value="">-- Seleccionar Cámara --</option>';
        data.cameras.forEach(cam => {
            const option = new Option(cam.name, cam.name);
            option.dataset.url = cam.url;
            ui.cameraSelector.add(option);
        });
    }
    
    function loadCamera(cameraName) {
        state.activeCamera = cameraName;
        const cameraData = state.homographies[cameraName];
        
        if (cameraData && cameraData.mapping_points) {
            state.cameraPoints = cameraData.mapping_points.camera;
            state.floorplanPoints = cameraData.mapping_points.floorplan;
        } else {
            resetPoints(false);
        }
        
        const selectedOption = Array.from(ui.cameraSelector.options).find(opt => opt.value === cameraName);
        if (selectedOption && selectedOption.dataset.url) {
            cameraImage.src = selectedOption.dataset.url;
            cameraImage.onload = () => setupCanvas(ui.cameraCanvas, cameraImage);
        } else {
            drawOnCanvas();
        }
        
        ui.toggleModeBtn.disabled = false;
        ui.saveHomographyBtn.disabled = false;
        ui.clearFloorplanBtn.disabled = false;
        ui.clearCameraBtn.disabled = false;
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
            ui.cameraNameInput.value = '';
            loadProject(state.projectName);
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
        loadProject(state.projectName);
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
        // Los puntos transformados que vienen del backend están en el espacio de la imagen original del plano
        state.transformedTestPoints = data.transformed_points;
        drawOnCanvas();
    }
    
    function resetPoints(clearFloorplan = true) {
        if (clearFloorplan) state.floorplanPoints = [];
        state.cameraPoints = [];
        state.testPoints = [];
        state.transformedTestPoints = [];
    }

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

        // Volver a dibujar si la ventana cambia de tamaño
        window.addEventListener('resize', drawOnCanvas);
    }
    
    init();
});