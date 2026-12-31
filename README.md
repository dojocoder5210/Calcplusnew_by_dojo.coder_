# Calc+ 3.1.0 для Android

Автономный калькулятор для Android 14 и новее. Интерфейс работает в системном Android WebView. Пакет `com.dojo.calc`, код версии 29, min SDK 34, target SDK 37.

## Возможности

- Обычные и научные операции, скобки, степени, корни и проценты.
- Точные дроби для базовой арифметики и отдельная настройка точности вывода. Тригонометрия и логарифмы используют приближённые значения.
- Отдельный калькулятор процентов и перевод целых чисел между BIN, OCT, DEC и HEX. Чтобы поменять основания местами, нажмите кнопку со стрелками. Коснитесь результата для копирования.
- Журнал вычислений, отмена очистки, настройка виброотклика.
- Русский и английский языки, светлая, тёмная и системная темы.

## Скриншоты

| Калькулятор | Научные операции | Меню | Системы счисления |
|---|---|---|---|
| ![Тёмная тема](docs/screenshots/calculator-dark.png) | ![Панель операций](docs/screenshots/scientific.png) | ![Меню](docs/screenshots/menu.png) | ![BIN](docs/screenshots/number-systems-dark.png) |
| ![Светлая тема](docs/screenshots/calculator-light.png) | ![Проценты](docs/screenshots/percent.png) | ![Журнал](docs/screenshots/history.png) | ![HEX](docs/screenshots/number-systems-light.png) |

[Настройки](docs/screenshots/settings.png) · [Альбомная ориентация](docs/screenshots/landscape.png)

## Установка и подпись

На устройстве с работающим WebView откройте подписанный `CalcPlus-3.1.0.apk` и подтвердите установку. Для обновления с сохранением данных необходим тот же сертификат. Архив исходников не содержит APK или ключа разработчика. Сборку со своим ключом проверяйте на отдельном устройстве или эмуляторе. Удаление установленной версии стирает её локальные данные.

## Сборка

Используются Java, HTML, CSS и JavaScript. В Linux потребуются Bash, JDK 21, Android SDK Platform 37, Android Build Tools 37 и `zip`. Укажите установленные каталоги, например:

```bash
export JAVA_HOME="$HOME/jdk-21"
export ANDROID_HOME="$HOME/Android/Sdk"
export ANDROID_PLATFORM=android-37
export BUILD_TOOLS_VERSION=37.0.0
./build.sh
```

`ANDROID_PLATFORM` — имя каталога в `$ANDROID_HOME/platforms`, `BUILD_TOOLS_VERSION` — в `$ANDROID_HOME/build-tools`. Замените примеры фактическими именами. При проверке использовались `android-37.0` для обоих каталогов. Поддерживается также `ANDROID_SDK_ROOT`. Результат — `dist/CalcPlus-3.1.0-unsigned.apk`.

Для сборки со своим ключом укажите `KEYSTORE` (путь к хранилищу), `KEY_ALIAS` (имя ключа) и `STORE_PASS_FILE` (путь к защищённому файлу с паролем) и запустите `./build.sh --sign`. Храните эти файлы вне репозитория. Подпись и выравнивание проверяются при сборке.

## Структура и тесты

- `src/MainActivity.java` — оболочка, локальная загрузка WebView и взаимодействие с Android.
- `src/AndroidManifest.xml`, `src/res/` — параметры пакета, значок и строки Android.
- `src/assets/` — интерфейс, стили, шрифты, словари и вычисления.
- `tests/converter/` — проверки преобразований, интерфейса и связанных сценариев.

Для проверок нужны Node.js, Python 3, `unzip`, Playwright и Chromium. Зависимости тестов устанавливаются отдельно. Из корня проекта:

```bash
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node tests/converter/check.cjs dist/CalcPlus-3.1.0-unsigned.apk
node tests/converter/stress.cjs dist/CalcPlus-3.1.0-unsigned.apk
```

Сценарии извлекают ресурсы APK во временный каталог. Для проверки установленного приложения требуется подписанный APK и Android-устройство.

## Конфиденциальность

Приложение не запрашивает сетевых разрешений. Настройки и журнал сохраняются локально. При копировании результата он попадает в системный буфер обмена.

## Лицензии и изменения

См. [сторонние компоненты](THIRD_PARTY_NOTICES.md) и [историю изменений](CHANGELOG.md). Условия использования исходного кода Calc+ приведены в [LICENSE](LICENSE). Условия сторонних компонентов относятся к соответствующим материалам.
