# mini-nest — Частина 1: IoC-контейнер, Частина 2: HTTP

Мінімальний DI-контейнер у стилі NestJS: `@Injectable()`, резолв за
`design:paramtypes`, `@Inject(token)`, скоупи `singleton`/`transient` та
детекція циклічних залежностей — плюс HTTP-шар поверх нього: маршрутизація
на декораторах контролерів і валідація DTO.

Частина 2 з 3. Далі: Лекція 8 — pipes, guards, interceptors, фільтри.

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

У Docker (частина 2, реальний сервер):

```bash
docker compose up api
curl localhost:3000/users/42
```

## Структура

```
src/
  decorators/
    injectable.ts        # @Injectable({ scope })
    inject.ts              # @Inject(token)
    controller.ts            # @Controller(prefix)
    methods.ts                 # @Get/@Post/@Put/@Patch/@Delete
    params.ts                    # @Body/@Param/@Query
  container.ts                    # Container: resolve/registerValue/registerClass
  tokens.ts                        # InjectionToken, приклад символьного токена
  router.ts                         # collectRoutes: метадані контролера → список маршрутів
  dispatcher.ts                      # HTTP-сервер поверх node:http
  pipes/
    validation.pipe.ts                 # plainToInstance + validate → DTO або ValidationException
  dto/
    create-user.dto.ts                   # DTO з правилами class-validator
  services/
    users.service.ts                       # приклад @Injectable() сервісу
  controllers/
    users.controller.ts                      # приклад @Controller('users')
  app.ts                                      # склеює Container + контролери + dispatcher
test/
  container.test.ts    # резолв графа, singleton/transient, @Inject, цикл
  router.test.ts         # збір маршрутів із метаданих, container-reuse контролера
  http.test.ts             # e2e: реальний сервер + fetch — param/query/body/валідація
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

### Частина 2: як параметр-декоратор знає, куди підставити значення

`@Body()`, `@Param(name)` і `@Query(name)` — це `ParameterDecorator`, а
компілятор викликає його з трійкою `(target, propertyKey, parameterIndex)`.
Імена параметрів на цьому етапі вже не існують (TypeScript їх не зберігає),
тому єдиний надійний ключ — саме `parameterIndex`. Кожен із трьох декораторів
дописує в метадані методу запис `{ [parameterIndex]: { type: 'body' | 'param' | 'query', name } }`
через `Reflect.defineMetadata(PARAMS_METADATA, map, target, propertyKey)`
([`src/decorators/params.ts`](src/decorators/params.ts)) — метадані
прив'язані саме до методу (третій аргумент `defineMetadata`), а не до всього
класу, бо різні методи контролера мають різні набори параметрів.

Під час запиту `dispatcher.ts` не вгадує аргументи — він читає ту саму мапу
(`Reflect.getMetadata(PARAMS_METADATA, controller.prototype, propertyKey)`,
зібрану в [`src/router.ts`](src/router.ts)), проходить по індексах `0..maxIndex`
і для кожного дивиться `type`: `param` → значення з named group регулярки
шляху, `query` → `URLSearchParams.get(name)`, `body` → розпарсене й
провалідоване тіло запиту. Результат — позиційний масив аргументів, яким
викликається `controllerInstance[propertyKey](...args)`. Порядок декораторів
на практиці не важливий: параметр-декоратори виконуються до декоратора
методу, а той — до декоратора класу, але кожен просто дописує свій запис у
метадані під власним `index`, тому підсумкова мапа однакова незалежно від
того, в якому порядку `@Get`/`@Param`/`@Query` написані в коді (це
перевіряє [`test/router.test.ts`](test/router.test.ts), збираючи маршрути з
контролера, де параметр-декоратори йдуть у довільному порядку відносно
методу).

`@Body()`-параметр додатково проходить [`src/pipes/validation.pipe.ts`](src/pipes/validation.pipe.ts):
клас DTO для нього береться не з `PARAMS_METADATA`, а з `design:paramtypes`
методу (той самий механізм, що й у контейнері частини 1, тільки застосований
до методу, а не конструктора) — `plainToInstance(DtoClass, rawBody)` спершу
перетворює сирий об'єкт на екземпляр класу, і лише тоді `validate(instance)`
із `class-validator` справді перевіряє його: без `plainToInstance` валідатор
отримав би plain object без метаданих класу і мовчки нічого б не знайшов.
Невалідне тіло кидає `ValidationException` зі списком
`{ field, constraints }[]` на кожне поле, який диспетчер серіалізує в
`400`; валідне тіло доходить до методу контролера вже як `instanceof
CreateUserDto`, а не сирий JSON.
