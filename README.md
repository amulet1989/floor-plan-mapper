# Herramienta de Mapeo de Planos con Interfaz Web

Esta es una aplicación web diseñada para calcular la matriz de transformación de perspectiva (homografía) entre una imagen de cámara y una imagen de plano de planta. Permite a los usuarios gestionar proyectos, cargar múltiples vistas de cámara, dibujar y ajustar polígonos de correspondencia de forma interactiva.

La aplicación está completamente containerizada con Docker para una configuración y despliegue sencillos.

---

## ▶️ Características Principales

* **Gestión de Proyectos**: Crea y carga proyectos por nombre para mantener tu trabajo organizado.
* **Múltiples Cámaras**: Asocia múltiples vistas de cámara a un único plano de planta dentro de cada proyecto.
* **Edición Interactiva de Polígonos**:
    * Añade puntos con un clic.
    * Arrastra y suelta puntos para un ajuste preciso.
    * Elimina el último punto con el clic derecho.
* **Cálculo y Persistencia**: Guarda las matrices de homografía y los puntos de mapeo para cada cámara en un archivo `homographies.yaml`.
* **Modo de Verificación**: Cambia a un modo de prueba para transformar nuevos puntos y verificar la precisión del mapeo.

---

## 🚀 Instalación y Ejecución

Solo necesitas tener **Docker** y **Docker Compose** instalados en tu sistema.

1.  **Clona o descarga este repositorio** en tu máquina local.
2.  **Abre una terminal** y navega hasta la carpeta raíz del proyecto (`floor-plan-mapper/`).
3.  **Construye y levanta los contenedores** con el siguiente comando:
    ```bash
    docker-compose up --build
    ```
4.  Una vez que el proceso termine, **abre tu navegador web** y ve a la siguiente dirección:
    [**http://localhost:5010**](http://localhost:5010)

---

## 🛠️ Uso Básico

1.  **Crea un proyecto nuevo** introduciendo un nombre y haciendo clic en "Crear Proyecto", o selecciona uno existente del menú desplegable.
2.  **Sube la imagen del plano de planta**.
3.  **Añade una cámara**:
    * Escribe un nombre para la cámara (ej: `cam-pasillo-1`).
    * Selecciona el archivo de imagen para esa cámara.
4.  **Selecciona la cámara** con la que quieres trabajar en el menú desplegable.
5.  **Dibuja los polígonos**: Haz clic en el plano y en la vista de la cámara para colocar al menos 4 puntos de correspondencia. Puedes arrastrarlos para ajustarlos.
6.  **Guarda la homografía**: Haz clic en el botón "Guardar Homografía" para calcular y almacenar la transformación.
7.  **Verifica los resultados**: Cambia a "Modo de Prueba" para dibujar nuevos polígonos en la vista de la cámara y verlos proyectados en el plano.

---

## 📂 Estructura del Proyecto

```
floor-plan-mapper/
├── backend
│   ├── app.py              # Servidor Flask (API)
│   ├── Dockerfile
│   ├── requirements.txt
│   └── uploads/            # (Ignorado por Git) Aquí se guardan los proyectos
├── docker-compose.yml
├── frontend
│   ├── index.html          # Estructura de la UI
│   └── static
│       ├── css/style.css
│       └── js/main.js      # Lógica de la interfaz
├── .gitignore
└── README.md

```