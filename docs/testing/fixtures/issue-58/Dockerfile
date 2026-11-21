FROM node:22-bookworm-slim

WORKDIR /app
COPY server.js .

USER node

EXPOSE 3000

HEALTHCHECK --interval=5s --timeout=3s --retries=2 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"

CMD ["node", "server.js"]
