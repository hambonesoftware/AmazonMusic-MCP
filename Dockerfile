FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
USER node
ENV MUSIC_MODE=demo MCP_TRANSPORT=http HOST=0.0.0.0 PORT=8787
EXPOSE 8787
CMD ["node","src/index.js"]
