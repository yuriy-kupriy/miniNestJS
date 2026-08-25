import 'reflect-metadata';
import { Container } from './container.js';
import { UsersController } from './controllers/users.controller.js';
import { createServer } from './dispatcher.js';
import { requestLoggingMiddleware } from './middleware/request-logging.middleware.js';

export function createApp() {
  const container = new Container();
  const server = createServer(container, [UsersController], { middleware: [requestLoggingMiddleware] });
  return { container, server };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { server } = createApp();
  const port = Number(process.env.PORT ?? 3000);
  server.listen(port, () => {
    console.log(`mini-nest listening on http://localhost:${port}`);
  });
}
