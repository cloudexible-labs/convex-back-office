import { defineApp } from "convex/server";
import backOffice from "convex-back-office/convex.config.js";

const app = defineApp();
app.use(backOffice, { httpPrefix: "/comments/" });

export default app;
