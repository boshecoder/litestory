# LiteStory

Минималистичный движок визуальных новелл: TypeScript/Canvas-рантайм, собственный
язык LiteScript, папка контента с манифестом и сборка под web, Android и desktop.
Меню, настройки, сохранения и мобильные кнопки вынесены в отдельные модули.

## Быстрый старт

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # headless-тесты парсера, линковки и интерпретатора
npm run build    # проверка типов + dist/
```

Демо лежит в `public/content/demo/`. Другая история открывается через
`?story=<имя>` (папка `public/content/<имя>/`).

## Возможности

- сцены, спрайты, фоны, диалоги, выборы, переменные, условия, переходы;
- многофайловые истории: манифест перечисляет скрипты, метки видны между файлами;
- анимации спрайтов (`move`, `shake`, `pulse`), видео-вставки;
- экранные кнопки: меню, сохранить, загрузить, пропуск, авто, журнал, настройки,
  полноэкранный режим;
- три слота сохранений с датой и превью последней реплики;
- журнал прочитанного, настройки скорости текста, авто-задержки, размера текста
  и громкости; настройки сохраняются на устройстве;
- тема интерфейса задаётся в манифесте (`ui`) и частично кастомизируется;
- landscape-first вёрстка, подсказка повернуть телефон, блокировка ориентации
  через fullscreen API там, где браузер это разрешает;
- заготовка под Lua без полноценного внедрения.

## Структура

```
src/app.ts        загрузка истории, панели, сохранения, запуск
src/engine/       токенайзер, парсер, AST, интерпретатор, выражения, состояние
src/render/       Canvas-рендер, тема, ассеты, анимации, видео, история реплик
src/platform/     аудио, ориентация/fullscreen, заготовка Lua
src/ui/           HUD, меню, настройки, журнал, слоты, localStorage
public/content/   истории: manifest.json + scripts/*.ls + assets/
tests/            headless-тесты движка
capacitor.config.json
```

Ядро не зависит от Canvas: интерпретатор общается с рантаймом через
`StoryRuntime` (`src/engine/runtime.ts`). Меню и настройки — отдельные модули
`src/ui/menu.ts`, `src/ui/settings-panel.ts`, `src/ui/settings-store.ts`.

## Как это работает

1. `src/app.ts` читает `manifest.json` истории, загружает ассеты и скрипты.
2. Каждый `.ls`-файл проходит токенайзер и парсер; `linkModules` объединяет
   метки из `scripts` в одну программу и проверяет дубликаты/переходы.
3. `Interpreter` выполняет команды и общается с `StoryRuntime`: показать реплику,
   сменить сцену, проиграть анимацию/видео, спросить выбор.
4. `Renderer` рисует сцену на Canvas, печатает текст, ведёт журнал и управляет
   режимами skip/auto/pause. UI-модули рисуют HUD и панели поверх игры.
5. Сохранения и настройки хранятся в `localStorage`; слот хранит метку,
   переменные и превью, а не позицию внутри метки.
6. `src/platform/` изолирует браузерные API: звук, ориентация/fullscreen,
   будущая Lua-песочница.

## Манифест истории

```json
{
  "title": "My Story",
  "start": "start",
  "scripts": [
    "scripts/main.ls",
    "scripts/chapter1.ls",
    "scripts/finale.ls"
  ],
  "assets": {
    "classroom": "assets/classroom.svg",
    "alice": "assets/alice.svg",
    "theme": "assets/theme.wav",
    "intro": "assets/intro.mp4"
  },
  "ui": {
    "accent": "#ffd27a",
    "fontFamily": "system-ui, sans-serif"
  },
  "lua": []
}
```

`script` (одна строка) ещё поддерживается для обратной совместимости, но
`scripts` — основной способ. Метки из разных файлов линкуются в один проект;
дубликаты имён запрещены.

## Язык LiteScript

Линейный синтаксис, отступы необязательны, комментарии — `--`.

```lua
label start
  scene "classroom" fade 0.6
  audio play "theme" loop
  show alice "alice" at left fade 0.4
  animate alice pulse duration 0.5
  say alice "Привет!"
  set trust = 0
  choice
    option "Поздороваться" goto greet
    option "Промолчать" goto ignore
  end
```

### Команды

| Команда | Назначение |
| --- | --- |
| `label <name>` | метка для переходов (верхний уровень) |
| `say [speaker] "text"` | реплика; без speaker — рассказчик |
| `bg "asset" [fade n]` | сменить фон |
| `show <id> "asset" [at left\|center\|right] [fade n]` | показать спрайт |
| `hide <id> [fade n]` | убрать спрайт |
| `scene "asset" [fade n]` | новая сцена: фон + очистка всех спрайтов |
| `scene clear [fade n]` | пустая сцена (без фона и спрайтов) |
| `clear [fade n]` | убрать все спрайты, фон оставить |
| `animate <id> move left\|center\|right [duration n]` | перемещение спрайта |
| `animate <id> shake [duration n]` | тряска |
| `animate <id> pulse [duration n]` | пульсация |
| `video "asset" [loop] [noskip]` | видео-вставка; по умолчанию пропускается тапом |
| `set <var> = \| += \| -= <expr>` | переменная |
| `if <expr>` / `elif` / `else` / `end` | ветвление |
| `jump <label>` | переход |
| `choice` / `option "text" goto <label>` / `end` | выбор |
| `wait <seconds>` | пауза |
| `audio play\|stop "asset" [loop]` | музыка/звук |
| `finish` | конец истории |

### Выражения

Числа, строки, `true`/`false`, переменные, `+ - * / %`, сравнения
`== != < <= > >=`, `and or not`, скобки. Неизвестная переменная равна `0`.

## Управление

- **HUD**: Меню, Сохранить (быстрый слот 1), Загрузить (открывает слоты),
  Пропуск, Авто, Журнал, Настройки, Экран.
- **Клавиатура**: `Space`/`Enter`/`→` — дальше, `1…9` — выбор, `F5` — быстрое
  сохранение, `F9` — быстрая загрузка, `Esc` — меню/закрыть панель.
- **Тап по сцене** — дальше; по кнопкам HUD — соответствующие действия.
- **Пропуск** останавливается на выборах; **Авто** ждёт окончания печати текста.
- В портретной ориентации на телефоне показывается подсказка повернуть
  устройство. Кнопка «Экран» включает fullscreen и пытается зафиксировать
  landscape.

## Сохранения и настройки

- Слоты: `litestory:save:<story>:<slot>` (три штуки), хранят метку, переменные,
  дату и превью последней реплики.
- Настройки: `litestory:settings` (скорость текста, задержка авто, размер текста,
  громкость). Пишутся в `localStorage` при каждом изменении.
- В консоли доступен `window.litestory` с `save(slot)`, `load(slot)`,
  `restart()`, `openMenu()`, `renderer`, `settings`, `program`.

## Lua (заготовка)

`src/platform/scripting/lua.ts` содержит интерфейс `LuaHost` и заглушку:
`available = false`, монтирование модуля бросает понятную ошибку. Манифест уже
умеет поле `lua: []`; полноценная песочница Lua будет отдельным этапом.

## GitHub Actions

Готовые workflow лежат в `.github/workflows/`:

- `ci.yml` — на push в `main`, pull request и вручную: `npm ci`, typecheck,
  тесты, сборка web; `dist/` публикуется артефактом `litestory-web`.
- `pages.yml` — деплой `dist/` на GitHub Pages при push в `main` или вручную.
  В настройках репозитория включите **Settings → Pages → Source: GitHub Actions**.
- `android.yml` — вручную (**Actions → Android APK → Run workflow**) или по
  тегу `v*`: собирает debug APK и публикует артефакт `litestory-debug-apk`.
  Для тега создаётся GitHub Release: в описание попадает README, а к релизу
  прикрепляются APK, `litestory-web.zip` и сам README.

Релиз создаётся тегом:

```bash
git tag v0.1.0
git push origin v0.1.0
```

После сборки откройте **Releases** — там будет APK, web-сборка и документация.

Локально Android SDK и JDK не нужны — всё делает раннер. APK в CI подписан
debug-ключом; для release-сборки добавьте keystore в secrets и настройте
`signingConfigs` в `android/app/build.gradle`.

## Сборка APK (Android)

Capacitor 9 требует Node.js >= 24, JDK 21 и Android SDK (Android Studio).
В GitHub Actions это уже настроено в `android.yml`. Локальная первичная настройка:

```bash
npm i -D @capacitor/cli@9.1.1 @capacitor/core@9.1.1 @capacitor/android@9.1.1
npx cap add android          # один раз, создаст android/
npm run android:sync         # build + cap sync
node scripts/configure-android.mjs   # android:screenOrientation="landscape"
cd android && ./gradlew assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`.
Скрипт `scripts/configure-android.mjs` сам выставляет альбомную ориентацию у
`<activity>` в `android/app/src/main/AndroidManifest.xml`.

Десктоп: Tauri с `frontendDist: "../dist"`; web: раздавать `dist/`.

## Ограничения MVP

- нет кроссфейда фонов и переходов между сценами (только fade-in);
- сохранение хранит последнюю метку и переменные, а не позицию внутри метки;
- Lua и визуальный редактор — заготовки;
- видео требует поддержки формата WebView (mp4/webm) и автозапуск может быть
  ограничен политикой браузера (тогда видео стартует без звука).
