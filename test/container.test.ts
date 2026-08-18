import './setup.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Container } from '../src/container.js';
import { Inject } from '../src/decorators/inject.js';
import { Injectable } from '../src/decorators/injectable.js';
import { CONFIG } from '../src/tokens.js';

test('resolves a graph recursively: A -> B -> C', () => {
  @Injectable()
  class C {
    readonly value = 'c';
  }

  @Injectable()
  class B {
    constructor(public readonly c: C) {}
  }

  @Injectable()
  class A {
    constructor(public readonly b: B) {}
  }

  const container = new Container();
  const a = container.resolve<A>(A);

  assert.ok(a.b instanceof B);
  assert.ok(a.b.c instanceof C);
  assert.equal(a.b.c.value, 'c');
});

test('singleton scope returns the same instance', () => {
  @Injectable()
  class Singleton {}

  const container = new Container();
  assert.equal(container.resolve(Singleton), container.resolve(Singleton));
});

test('transient scope returns a new instance every time', () => {
  @Injectable({ scope: 'transient' })
  class Transient {}

  const container = new Container();
  assert.notEqual(container.resolve(Transient), container.resolve(Transient));
});

test('@Inject(token) resolves a value registered under that token', () => {
  @Injectable()
  class Service {
    constructor(@Inject(CONFIG) public readonly config: unknown) {}
  }

  const container = new Container();
  container.registerValue(CONFIG, { some: 'config' });

  const service = container.resolve<Service>(Service);
  assert.deepEqual(service.config, { some: 'config' });
});

test('circular dependency throws a descriptive error naming the whole chain', () => {
  @Injectable()
  class A {
    constructor(@Inject('B') public readonly b: unknown) {}
  }

  @Injectable()
  class B {
    constructor(@Inject('A') public readonly a: unknown) {}
  }

  const container = new Container();
  container.registerClass('A', A);
  container.registerClass('B', B);

  assert.throws(
    () => container.resolve('A'),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!(error instanceof RangeError));
      assert.match((error as Error).message, /A -> B -> A/);
      return true;
    },
  );
});

test('resolving a class without @Injectable() throws a clear error', () => {
  class Plain {}

  const container = new Container();
  assert.throws(() => container.resolve(Plain), /not decorated with @Injectable\(\)/);
});
