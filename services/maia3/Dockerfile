FROM python:3.12-slim
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends git > /dev/null && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir "git+https://github.com/CSSLab/maia3.git@1e13597c42d4858b7cfd7cfdae01e297263364b2"
COPY requirements.txt /app/
RUN pip install --no-cache-dir -r /app/requirements.txt
# The default model ships in the image so the service starts offline.
RUN python -c "from maia3.uci import Maia3UCIEngine, parse_args; Maia3UCIEngine(parse_args(['--model', 'maia3-5m', '--device', 'cpu'])).ensure_model_loaded()"
WORKDIR /app
COPY maia3_service ./maia3_service
COPY tests ./tests
ENV MAIA3_MODEL=maia3-5m MAIA3_THREADS=1
EXPOSE 8000
CMD ["uvicorn", "maia3_service.app:app", "--host", "0.0.0.0", "--port", "8000"]
