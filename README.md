# mini-nest — Частина 1: IoC-контейнер

Мінімальний DI-контейнер у стилі NestJS: `@Injectable()`, резолв за
`design:paramtypes`, `@Inject(token)`, скоупи `singleton`/`transient` та
детекція циклічних залежностей.

Частина 1 з 3. Далі: Лекція 7 — контролери й DTO, Лекція 8 — pipes, guards,
interceptors, фільтри.

## Як запустити

```bash
npm install
npm test
```

`npm test` компілює проєкт (`tsc`) і запускає тести вбудованим test runner'ом
Node (`node --test`) — метадані декораторів емітить саме `tsc`, тому тести
завжди йдуть через зібраний `dist/`, а не напряму через `.ts`.

У Docker:

```bash
docker compose run --rm api npm test
```

## Структура

```
src/
  decorators/
    injectable.ts   # @Injectable({ scope })
    inject.ts        # @Inject(token)
  container.ts        # Container: resolve/registerValue/registerClass
  tokens.ts            # InjectionToken, приклад символьного токена
test/
  container.test.ts    # резолв графа, singleton/transient, @Inject, цикл
```

## Як це працює

`@Injectable()` — це рівно два виклики `Reflect.defineMetadata`: один
позначає клас як придатний до створення контейнером, другий записує його
скоуп (`singleton` за замовчуванням, або `transient`, якщо передати
`{ scope: 'transient' }`).

Головна магія відбувається не в декораторі, а у прапорці компілятора
`emitDecoratorMetadata` (разом із `experimentalDecorators`, обидва увімкнені
в [`tsconfig.json`](tsconfig.json)). Коли він увімкнений, TypeScript сам, під
час компіляції, генерує для кожного **задекорованого** класу виклик
`Reflect.defineMetadata('design:paramtypes', [ТипПараметра1, ТипПараметра2, ...], Target)`.
Це стається лише якщо на класі є хоча б один декоратор — клас без
`@Injectable()` не отримає `design:paramtypes` навіть при увімкненому
`emitDecoratorMetadata`, тому що для TS немає сигналу, що метадані цього
класу комусь знадобляться.

`Container.resolve()` читає цей масив через
`Reflect.getMetadata('design:paramtypes', Target)` і рекурсивно резолвить
кожен тип-параметр, будуючи граф залежностей знизу вгору. Для параметрів,
позначених `@Inject(token)`, тип із `design:paramtypes` ігнорується — і не
випадково: TypeScript-типи стираються під час компіляції, а інтерфейси
взагалі не існують у рантаймі, тому в `design:paramtypes` вони перетворюються
на голий `Object`. Явний токен (`Symbol` або рядок) — єдиний спосіб сказати
контейнеру, що саме підставити.

Резолв веде `path: string[]` — список імен класів/токенів у поточному
ланцюжку резолву, який передається рекурсивно (новим масивом на кожен
виклик, без мутації спільного стану). Якщо клас, до якого контейнер уже
підійшов повторно, зустрічається в `path` — це цикл, і кидається
`Error('Circular dependency detected: A -> B -> A')` замість
`RangeError: Maximum call stack size exceeded`, який був би без цієї
перевірки.

**Важливо:** `tsx`/`esbuild` не використовуються для запуску тестів — їхній
трансформер не емітить `design:paramtypes` навіть при увімкненому
`emitDecoratorMetadata` (перевірено окремо: `Reflect.getMetadata(...)`
повертає `undefined`). Тому тести компілюються справжнім `tsc` і запускаються
вже як звичайний JS через `node --test`.
