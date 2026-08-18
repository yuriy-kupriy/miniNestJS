import './setup.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Container } from '../src/container.js';
import { UsersController } from '../src/controllers/users.controller.js';
import { UsersService } from '../src/services/users.service.js';
import { collectRoutes } from '../src/router.js';

test('collectRoutes reads routes purely from decorator metadata', () => {
  const routes = collectRoutes(UsersController);

  assert.equal(routes.length, 5);

  const findAll = routes.find((r) => r.method === 'GET' && r.regex.test('/users'));
  assert.ok(findAll);

  const findOne = routes.find((r) => r.method === 'GET' && r.regex.test('/users/42'));
  assert.ok(findOne);
  assert.deepEqual({ ...findOne!.regex.exec('/users/42')?.groups }, { id: '42' });

  const create = routes.find((r) => r.method === 'POST' && r.regex.test('/users'));
  assert.ok(create);
});

test('controller resolved through the Container shares the same service singleton', () => {
  const container = new Container();
  const controller = container.resolve<UsersController>(UsersController);

  assert.equal(controller.usersService, container.resolve(UsersService));
});
