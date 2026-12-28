import { defineRailway, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "vibeleague";
export default defineRailway(() => {
  const vibeleague = service("vibeleague", {
    build: { buildEnvironment: "V3", builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    healthcheck: "/api/health",
    replicas: { "ams": 1 },
  });

  return project("VibeLeague", {
    variables: { managed: false },
    resources: [vibeleague],
  });
});
