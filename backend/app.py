import os
import uuid
import cv2
import numpy as np
import yaml
import re
from flask import Flask, request, jsonify, send_from_directory

# --- CONFIGURACIÓN ---
FRONTEND_FOLDER = '/app/frontend'
UPLOAD_FOLDER = 'uploads'

app = Flask(__name__, static_folder=os.path.join(FRONTEND_FOLDER, 'static'))
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

def sanitize_filename(name):
    """Limpia un nombre para que sea seguro para usar como nombre de archivo/directorio."""
    return re.sub(r'[^a-zA-Z0-9_-]', '_', name)

# --- RUTAS DE LA INTERFAZ ---
@app.route('/')
def serve_index():
    return send_from_directory(FRONTEND_FOLDER, 'index.html')

@app.route('/uploads/<path:filename>')
def serve_uploaded_file(filename):
    return send_from_directory(os.path.join(app.config['UPLOAD_FOLDER']), filename)

# --- API PARA GESTIÓN DE PROYECTOS ---
@app.route('/api/projects', methods=['GET'])
def get_projects():
    """Lista todos los proyectos existentes."""
    projects = [d for d in os.listdir(UPLOAD_FOLDER) if os.path.isdir(os.path.join(UPLOAD_FOLDER, d))]
    return jsonify(projects)

@app.route('/api/project', methods=['POST'])
def create_project():
    """Crea un nuevo proyecto con un nombre específico."""
    data = request.get_json()
    project_name = sanitize_filename(data.get('project_name'))
    if not project_name:
        return jsonify({"error": "Project name is required"}), 400
    
    project_path = os.path.join(UPLOAD_FOLDER, project_name)
    if os.path.exists(project_path):
        return jsonify({"error": "Project with this name already exists"}), 409
        
    os.makedirs(project_path)
    return jsonify({"message": f"Project '{project_name}' created successfully", "project_name": project_name})

@app.route('/api/project/<project_name>', methods=['GET'])
def get_project_data(project_name):
    """Obtiene todos los datos de un proyecto (imágenes y homografías)."""
    project_path = os.path.join(UPLOAD_FOLDER, project_name)
    if not os.path.exists(project_path):
        return jsonify({"error": "Project not found"}), 404

    # Cargar datos de homografía si existen
    homography_data = {}
    yaml_path = os.path.join(project_path, 'homographies.yaml')
    if os.path.exists(yaml_path):
        with open(yaml_path, 'r') as f:
            homography_data = yaml.safe_load(f) or {}

    # Encontrar imágenes
    files = os.listdir(project_path)
    floorplan_url = None
    cameras = []
    for file in files:
        if file.lower().startswith('floorplan.'):
            floorplan_url = f"/uploads/{project_name}/{file}"
        elif file.lower().endswith(('.jpg', '.jpeg', '.png')):
            camera_name = os.path.splitext(file)[0]
            cameras.append({
                "name": camera_name,
                "url": f"/uploads/{project_name}/{file}"
            })
            
    return jsonify({
        "project_name": project_name,
        "floorplan_url": floorplan_url,
        "cameras": cameras,
        "homographies": homography_data
    })
    
# --- API PARA CÁMARAS Y HOMOGRAFÍAS ---
@app.route('/api/project/<project_name>/upload', methods=['POST'])
def upload_file(project_name):
    """Sube una imagen (plano o cámara) a un proyecto."""
    if 'file' not in request.files:
        return jsonify({"error": "No file part"}), 400
    file = request.files['file']
    
    upload_type = request.form.get('type') # 'floorplan' o 'camera'
    
    project_path = os.path.join(UPLOAD_FOLDER, project_name)
    if not os.path.exists(project_path):
        return jsonify({"error": "Project not found"}), 404
    
    if upload_type == 'floorplan':
        filename = f"floorplan{os.path.splitext(file.filename)[1]}"
    elif upload_type == 'camera':
        camera_name = sanitize_filename(request.form.get('camera_name'))
        if not camera_name:
            return jsonify({"error": "Camera name is required"}), 400
        filename = f"{camera_name}{os.path.splitext(file.filename)[1]}"
    else:
        return jsonify({"error": "Invalid upload type"}), 400
        
    file.save(os.path.join(project_path, filename))
    return jsonify({"message": "File uploaded successfully", "file_url": f"/uploads/{project_name}/{filename}"})

@app.route('/api/project/<project_name>/homography', methods=['POST'])
def save_homography(project_name):
    """Calcula y guarda la homografía para una cámara específica."""
    data = request.get_json()
    camera_name = data.get('camera_name')
    puntos_cam = np.float32(data.get('camera_points'))
    puntos_plano = np.float32(data.get('floorplan_points'))

    if len(puntos_cam) < 4 or len(puntos_plano) < 4:
        return jsonify({"error": "Se necesitan al menos 4 puntos de correspondencia."}), 400
        
    M, _ = cv2.findHomography(puntos_cam, puntos_plano, cv2.RANSAC, 5.0)
    
    project_path = os.path.join(UPLOAD_FOLDER, project_name)
    yaml_path = os.path.join(project_path, 'homographies.yaml')
    
    homography_data = {}
    if os.path.exists(yaml_path):
        with open(yaml_path, 'r') as f:
            homography_data = yaml.safe_load(f) or {}
            
    homography_data[camera_name] = {
        'homography_matrix': M.tolist(),
        'mapping_points': {
            'camera': np.array(puntos_cam).round(2).tolist(),
            'floorplan': np.array(puntos_plano).round(2).tolist()
        }
    }
    
    with open(yaml_path, 'w') as f:
        yaml.dump(homography_data, f, sort_keys=False)
        
    return jsonify({"message": "Homography saved", "matrix": M.tolist()})

@app.route('/api/project/<project_name>/transform_points', methods=['POST'])
def transform_points(project_name):
    """Transforma puntos de prueba usando la matriz de una cámara."""
    data = request.get_json()
    camera_name = data.get('camera_name')
    puntos_prueba = np.array([data.get('test_points')], dtype=np.float32)

    project_path = os.path.join(UPLOAD_FOLDER, project_name)
    yaml_path = os.path.join(project_path, 'homographies.yaml')

    if not os.path.exists(yaml_path):
        return jsonify({"error": "Homography file not found"}), 404
    
    with open(yaml_path, 'r') as f:
        config_data = yaml.safe_load(f)
        
    M = np.array(config_data[camera_name]['homography_matrix'])
    puntos_transformados = cv2.perspectiveTransform(puntos_prueba, M)
    
    return jsonify({"transformed_points": puntos_transformados[0].tolist()})


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)