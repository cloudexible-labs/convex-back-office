import { cronJobs } from "convex/server";
import { internal } from "./_generated/api.js";

const crons = cronJobs();

crons.interval("clear unused uploads", { hours: 6 }, internal.uploads.sweep);

export default crons;
