FROM python:3.12-slim
WORKDIR /app
COPY server.py rca_agent.py ./
ENV PORT=8080 PROVIDER=claude
EXPOSE 8080
# Run as non-root
RUN useradd -m appuser
USER appuser
CMD ["python", "server.py"]
