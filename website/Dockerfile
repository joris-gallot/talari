# syntax=docker/dockerfile:1.29
# Built from the repository's root: the site reads the app's skins/ and theme.json at build time.
FROM node:26.13.1-alpine AS build

WORKDIR /app/website

# pnpm runs its pre-script deps check non-interactively; without this it aborts on no TTY.
ENV CI=true

RUN npm i -g corepack@latest && corepack enable

COPY website/package.json website/pnpm-lock.yaml ./

RUN pnpm install --frozen-lockfile

COPY skins /app/skins
COPY theme.json /app/theme.json
COPY website ./

RUN pnpm build

FROM nginx:alpine AS runtime

COPY website/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/website/dist /usr/share/nginx/html

EXPOSE 80
