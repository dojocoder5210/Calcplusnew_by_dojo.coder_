// Для нового языка добавьте словарь с теми же ключами и названием языка
// на нём самом. Непереведённые строки берутся из английского словаря.
const i18n = (() => {
  const messages = {
    en: {
      languageName: 'English', language: 'Language', system: 'System',
      menu: 'Menu', calculator: 'Calculator', percentCalc: 'Percent', theme: 'Theme',
      converter: 'Number Systems', baseFrom: 'Input base', baseTo: 'Output base', swap: 'Swap bases',
      settings: 'Settings', journal: 'History', about: 'About', developer: 'Developer',
      version: 'Version', dark: 'Dark', light: 'Light', systemTheme: 'System',
      precision: 'Decimal places', auto: 'Auto', haptic: 'Haptic feedback',
      close: 'Close', back: 'Back', clear: 'Clear', backspace: 'Delete last digit',
      sign: 'Change sign', expression: 'Expression', equals: 'Equals',
      science: 'Scientific functions', copy: 'Copy result', copied: 'Copied',
      of: 'Percent of', ratio: 'Percent ratio', change: 'Percent change',
      percent: 'Percent (%)', number: 'Number', result: 'Result', part: 'Part',
      total: 'Total', original: 'Original value', newValue: 'New value',
      session: 'History (this session)', today: 'Today', yesterday: 'Yesterday',
      undated: 'Undated', remove: 'Delete entry', undo: 'Restore history',
      clearHistory: 'Clear history', divideZero: 'Cannot divide by zero.\n\nPress Clear to continue.',
      division: 'Division by zero', domain: 'Domain error', invalid: 'Invalid expression',
      overflow: 'Numeric overflow', underflow: 'Numeric underflow', undefinedResult: 'Undefined result',
      add: 'Add', subtract: 'Subtract', multiply: 'Multiply', divide: 'Divide',
      decimal: 'Decimal point', open: 'Open parenthesis', end: 'Close parenthesis',
      percentKey: 'Percent', radians: 'Radians', degrees: 'Degrees', sin: 'Sine',
      cos: 'Cosine', ctg: 'Cotangent', power: 'Raise to a power', ln: 'Natural logarithm',
      lg: 'Base-10 logarithm', square: 'Square', reciprocal: 'Reciprocal',
      sqrt: 'Square root', factorial: 'Factorial', pi: 'Pi'
    },
    ru: {
      languageName: 'Русский', language: 'Язык', system: 'Системный',
      menu: 'Меню', calculator: 'Калькулятор', percentCalc: 'Проценты', theme: 'Тема',
      converter: 'Системы счисления', baseFrom: 'Исходная система счисления', baseTo: 'Система счисления результата', swap: 'Поменять системы местами',
      settings: 'Настройки', journal: 'История', about: 'О приложении', developer: 'Разработчик',
      version: 'Версия', dark: 'Тёмная', light: 'Светлая', systemTheme: 'Системная',
      precision: 'Знаков после запятой', auto: 'Авто', haptic: 'Виброотклик',
      close: 'Закрыть', back: 'Назад', clear: 'Очистить', backspace: 'Удалить последний символ',
      sign: 'Сменить знак', expression: 'Выражение', equals: 'Вычислить',
      science: 'Инженерные функции', copy: 'Скопировать результат', copied: 'Скопировано',
      of: 'Процент от числа', ratio: 'Процентное соотношение', change: 'Процентное изменение',
      percent: 'Процент (%)', number: 'Число', result: 'Результат', part: 'Часть',
      total: 'Целое', original: 'Было', newValue: 'Стало',
      session: 'История за сеанс', today: 'Сегодня', yesterday: 'Вчера',
      undated: 'Без даты', remove: 'Удалить запись', undo: 'Восстановить историю',
      clearHistory: 'Очистить историю', divideZero: 'Делить на ноль нельзя.\n\nЧтобы продолжить, нажмите на ластик.',
      division: 'Деление на ноль', domain: 'Аргумент вне области определения',
      invalid: 'Некорректное выражение', overflow: 'Слишком большое число',
      underflow: 'Слишком малое число', undefinedResult: 'Результат не определён',
      add: 'Сложить', subtract: 'Вычесть', multiply: 'Умножить', divide: 'Разделить',
      decimal: 'Десятичная запятая', open: 'Открыть скобку', end: 'Закрыть скобку',
      percentKey: 'Проценты', radians: 'Радианы', degrees: 'Градусы', sin: 'Синус',
      cos: 'Косинус', ctg: 'Котангенс', power: 'Возвести в степень', ln: 'Натуральный логарифм',
      lg: 'Десятичный логарифм', square: 'Возвести в квадрат', reciprocal: 'Обратное число',
      sqrt: 'Квадратный корень', factorial: 'Факториал', pi: 'Число пи'
    }
  };
  const native = window.CalcLanguage;
  const select = document.querySelector('#language');
  for (const code of Object.keys(messages).sort().reverse()) {
    select.add(new Option(messages[code].languageName, code));
  }
  let choice = 'system';
  try {
    choice = native ? native.getMode() : localStorage.getItem('calc.language') || 'system';
  } catch (_) { /* В приватном режиме настройки могут быть недоступны. */ }
  select.value = Object.hasOwn(messages, choice) ? choice : 'system';

  let locale, separator;
  const t = key => messages[locale][key] ?? messages.en[key];
  function apply() {
    const tag = select.value === 'system'
      ? native?.systemLanguage() || navigator.language || 'en' : select.value;
    const code = tag.toLowerCase().split(/[-_]/)[0];
    locale = Object.hasOwn(messages, code) ? code : 'en';
    document.documentElement.lang = locale;
    separator = new Intl.NumberFormat(locale).formatToParts(1.1).find(p => p.type === 'decimal').value;
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-label]')) {
      el.setAttribute('aria-label', t(el.dataset.label));
    }
  }
  function update() {
    apply();
    window.dispatchEvent(new Event('calc-language'));
  }
  select.onchange = () => {
    try {
      if (native) native.setMode(select.value);
      else localStorage.setItem('calc.language', select.value);
    } catch (_) { /* Перевод остаётся доступен до закрытия страницы. */ }
    update();
  };
  window.addEventListener('languagechange', () => {
    if (select.value === 'system') update();
  });
  apply();
  // Сохраняем точность исходной строки, не переводя её в Number.
  return { t, get locale() { return locale; }, number: s => s.replaceAll('.', separator) };
})();
