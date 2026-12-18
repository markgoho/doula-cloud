FROM golang:1.27.3 AS build
WORKDIR /src
COPY api/go.mod api/go.sum ./
RUN go mod download
COPY api/ .
ARG MAIN_PACKAGE=.
RUN CGO_ENABLED=0 go build -o /app ${MAIN_PACKAGE}

FROM gcr.io/distroless/static-debian12
COPY --from=build /app /app
ARG STATIC_DIR=api/internal/staticweb/empty
COPY ${STATIC_DIR} /web
ARG WEB_ROOT=
ENV WEB_ROOT=${WEB_ROOT}
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["/app"]
