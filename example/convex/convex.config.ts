import { defineApp } from "convex/server";
import backOffice from "convex-back-office/convex.config.js";

const app = defineApp();
app.use(backOffice);

export default app;
