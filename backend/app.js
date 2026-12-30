// Passenger startup file for cPanel "Setup Node.js App"
// (CloudLinux NodeJS Selector). Application root = fabriklo-web/backend,
// startup file = app.js.
//
// The real server is TypeScript compiled to dist/index.js (ESM, because
// package.json has "type": "module"). Passenger loads this file first;
// a dynamic import starts the compiled server, which listens on
// process.env.PORT (set by Passenger — do not hardcode a port).
import("./dist/index.js").catch((err) => {
  console.error("Failed to start Fabriklo backend:", err);
  process.exit(1);
});
