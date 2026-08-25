# mini-nest — власний IoC-контейнер + HTTP-фреймворк

Мінімальний DI-контейнер у стилі NestJS: `@Injectable()`, резолв за
`design:paramtypes`, `@Inject(token)`, скоупи `singleton`/`transient` та
детекція циклічних залежностей — HTTP-шар поверх нього: маршрутизація на
декораторах контролерів — і повний життєвий цикл запиту: Middleware, Guard,
Interceptor, Pipe (Zod) та Exception Filter, з наскрізним `requestId` через
`AsyncLocalStorage`.

Частина 3 з 3 (фінальна).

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

У Docker (реальний сервер):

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
    params.ts                    # @Body(schema)/@Param/@Query
    use-guards.ts                   # @UseGuards(...guards) — метод-декоратор
    use-interceptors.ts               # @UseInterceptors(...interceptors) — клас-декоратор
  container.ts                          # Container: resolve/registerValue/registerClass
  tokens.ts                              # InjectionToken, приклад символьного токена
  router.ts                               # collectRoutes: метадані контролера → список маршрутів
  dispatcher.ts                             # HTTP-сервер: весь життєвий цикл запиту
  http-error.ts                               # HttpError — база для transport-рівня помилок
  context/
    request-context.ts                          # AsyncLocalStorage: runWithRequestContext, getRequestId
  errors/
    not-found.error.ts                             # NotFoundError — доменна помилка
  middleware/
    middleware.ts                                    # тип Middleware
    request-logging.middleware.ts                      # дефолтний middleware: логує вхідний запит
  guards/
    guard.ts                                             # інтерфейс Guard
    auth.guard.ts                                          # AuthGuard — перевіряє заголовок Authorization
  interceptors/
    interceptor.ts                                           # інтерфейс Interceptor + InterceptorContext
    logging.interceptor.ts                                     # LoggingInterceptor — міряє тривалість
  filters/
    exception.filter.ts                                          # toHttpResponse: мапінг помилок у HTTP
  pipes/
    zod-validation.pipe.ts                                         # валідація на Zod 4
  dto/
    create-user.schema.ts                                            # z.object(...) — схема + інферований тип
  services/
    users.service.ts                                                   # приклад @Injectable() сервісу
  controllers/
    users.controller.ts                                                  # приклад @Controller('users')
  app.ts                                                                   # склеює Container + контролери + dispatcher
test/
  container.test.ts        # резолв графа, singleton/transient, @Inject, цикл
  router.test.ts             # збір маршрутів із метаданих, container-reuse контролера
  http.test.ts                 # e2e: реальний сервер + fetch — param/query/body/валідація
  lifecycle-order.test.ts        # точний порядок Middleware→Guard→Interceptor→Pipe→Handler
  request-context.test.ts          # X-Request-Id, ізоляція паралельних запитів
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

`@Body()`-параметр додатково проходить через Pipe (детальніше — у розділі
частини 3 нижче, механізм валідації відтоді переїхав на Zod).

### Частина 3: життєвий цикл запиту

```
             ┌──────────────────────────────────────────────────────────┐
             │                     кожен HTTP-запит                     │
             └──────────────────────────────────────────────────────────┘
                                      │
                                      ▼
                              ┌───────────────┐
                              │   Middleware   │  глобальний, для КОЖНОГО
                              │ (X-Request-Id  │  запиту (навіть 404/403);
                              │  вже в ALS)     │  не може відхилити запит
                              └───────┬───────┘
                                      ▼
                                ┌───────────┐
                                │   Guard   │  тільки boolean; false → 403,
                                │  (auth?)  │  нижче нічого не викликається
                                └─────┬─────┘
                                      ▼ true
                          ┌───────────────────────┐
                          │  Interceptor (before)  │  код ДО next()
                          └───────────┬───────────┘
                                      ▼
                                  ┌───────┐
                                  │  Pipe │  Zod schema.safeParse — валідація/
                                  │ (Zod) │  трансформація одного @Body()-аргументу
                                  └───┬───┘
                                      ▼
                                ┌───────────┐
                                │  Handler  │  метод контролера
                                └─────┬─────┘
                                      ▼
                          ┌───────────────────────┐
                          │  Interceptor (after)   │  код ПІСЛЯ next() —
                          └───────────┬───────────┘  тільки якщо next() не впав
                                      ▼
                              HTTP-відповідь

  Будь-який кидок на кроках Guard/Pipe/Handler/Interceptor (крім самого
  Guard, який лише повертає boolean і ніколи не кидає) ловиться ОДНИМ
  try/catch навколо всього циклу (src/dispatcher.ts) і йде в
  Exception Filter (src/filters/exception.filter.ts) — єдине місце, що
  вирішує фінальний HTTP-статус/тіло для помилок:

    NotFoundError      → 404 { error: <message> }
    ValidationError     → 400 { errors: [{ field, message }] }
    HttpError-нащадки    → власний status/тіло (malformed body, 413, …)
    будь-що інше           → 500 { error: 'Internal Server Error' }, без
                              стек-трейсу й оригінального повідомлення
```

Точний порядок шести етапів (`middleware`, `guard`, `interceptor:before`,
`pipe`, `handler`, `interceptor:after`) зафіксований тестом
[`test/lifecycle-order.test.ts`](test/lifecycle-order.test.ts): тестовий
контролер зі своїми `Guard`/`Interceptor`/`middleware`-шпигунами пише мітки
у спільний масив під час РЕАЛЬНОГО HTTP-запиту, і тест звіряє його з
очікуваною послідовністю один-в-один.

**Guard проти Interceptor.** Guard відповідає лише на одне питання —
«пускати чи ні» — до всього іншого, і не може вплинути на відповідь: його
сигнатура (`canActivate(req): boolean`) фізично не дає йому доступу до
`res`. Interceptor, навпаки, обгортає виклик (`intercept(ctx, next)`) і
бачить і момент до, і момент після — рівно тому `LoggingInterceptor` може
поставити таймер до `next()` і залогувати тривалість після нього, а Guard
для такого не підходить у принципі.

**Чому Pipe — це Zod, а не class-validator.** `@Body(schema)` тепер приймає
Zod-схему напряму замість DTO-класу з `design:paramtypes`: Zod не потребує
декораторів чи стирання типів — схема сама одночасно і валідує (`safeParse`),
і несе тип (`z.infer<typeof schema>`). Помилка розбору кидає власний
`ValidationError` зі списком `{ field, message }[]` (Zod 4: `error.issues`,
а не `error.errors` з v3 — типова пастка при пошуку прикладів у мережі).

**Чому AsyncLocalStorage, а не глобальна змінна.** Наївний варіант —
`let currentRequestId` на рівні модуля — ламається, щойно в обробнику
з'являється хоч один `await`: Node однопотоковий, і поки перший запит чекає
на `await` (читання тіла, звернення до "БД"), event loop встигає прийняти
й почати обробляти ДРУГИЙ запит, який перезапише той самий глобал своїм
id. Коли перший запит прокидається після `await` і логує
`currentRequestId`, там уже чужий id — той самий баг, що на Лекції 2 з
глобальним лічильником. `AsyncLocalStorage` натомість прив'язує сховище не
до модуля, а до самого ланцюжка асинхронних викликів (`async_hooks`): кожен
виклик `als.run(store, callback)` створює контекст, який автоматично
успадковується всіма `await`/`Promise`/`setTimeout` всередині `callback`,
незалежно від того, скільки інших запитів виконується паралельно. Саме
тому `als.run` в [`src/dispatcher.ts`](src/dispatcher.ts) обгортає ВЕСЬ
цикл запиту (middleware → guard → interceptor → pipe → handler → filter)
одним викликом — розклади цю обгортку на частини, і глибокий код (сервіс,
викликаний за два рівні від диспетчера) втратить доступ до сховища.
[`test/request-context.test.ts`](test/request-context.test.ts) доводить це
навантаженням: 10 паралельних запитів, кожен зі своїм `X-Request-Id` і
випадковою затримкою всередині обробника (щоб гарантувати реальне
переплетення event loop'а), і жодна відповідь не отримує чужий id.
`grep -n requestId src/services/*.ts` показує лише читання
(`const requestId = getRequestId()`) — жодного параметра з id у сигнатурі
`UsersService`.
