# Usa una imagen base de Python oficial
FROM python:3.9-slim

# Establece el directorio de trabajo dentro del contenedor
WORKDIR /app

# Copia el archivo de requerimientos e instala las dependencias
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copia el resto del código de la aplicación
COPY . .

# Expone el puerto en el que se ejecuta la aplicación
EXPOSE 5000

# Comando para ejecutar la aplicación usando Gunicorn
# Comando para ejecutar la aplicación usando el worker de gevent
CMD ["gunicorn", "--worker-class", "gevent", "--workers", "2", "--timeout", "120", "--bind", "0.0.0.0:5000", "app:app"]