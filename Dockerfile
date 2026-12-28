FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=optional --no-audit --no-fund && node -e "require('sharp')"
COPY build.js ./
COPY client/ client/
COPY public/ public/
RUN npm run build
COPY src/ src/
COPY model/ model/
COPY licenses/ licenses/

FROM build AS test
COPY tests/ tests/
RUN npm test

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production APP_HOST=0.0.0.0 PORT=5000 DB_FILE=/data/league.sqlite
RUN mkdir /data && chown node:node /data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build /app/src ./src
COPY --from=build /app/model ./model
COPY --from=build /app/licenses ./licenses
USER node
EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "src/server.js"]
