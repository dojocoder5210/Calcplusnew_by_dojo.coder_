'use strict';

const text = document.querySelector('#n1');
const formulaLine = document.querySelector('#displayFormula');
const resultLine = document.querySelector('#displayResult');
const hysBoard = document.querySelector('.hysBoard');
const { t } = i18n;
const ERR_DIV_MESS = 'divideZero';
const GREEN = 'var(--active-ink, #00cc6a)', WHITE = 'var(--normal-ink, #fff)';

const DOMAIN = 'domain', OVERFLOW = 'overflow';
const INVALID = 'invalid', UNDEFINED = 'undefinedResult';

function finite(n) {
  if (Number.isNaN(n)) throw new RangeError(DOMAIN);
  if (!Number.isFinite(n)) throw new RangeError(OVERFLOW);
  return n;
}

// Внутри выражения десятичные числа храним как сокращённые дроби.
// Сравниваем с нулём точно: фиксированный допуск уничтожил бы, например, 1e-30.
function ratio(n, d = 1n) {
  if (!d) throw new RangeError(n ? ERR_DIV_MESS : UNDEFINED);
  if (!n) return {n:0n,d:1n};
  if (d < 0n) { n = -n; d = -d; }
  let a = n < 0n ? -n : n, b = d;
  while (b) [a,b] = [b,a%b];
  n /= a; d /= a;
  if (String(n).length > 1500 || String(d).length > 1500 ||
      (n < 0n ? -n : n) > BigInt(Number.MAX_VALUE)*d) throw new RangeError(OVERFLOW);
  return {n,d};
}
function exact(value) {
  if (typeof value === 'object') return value;
  const [mantissa,exp='0'] = String(value).toLowerCase().split('e');
  const [whole,part=''] = mantissa.split('.');
  const digits = BigInt(whole+part);
  if (!digits) return ratio(0n);
  const shift = Number(exp)-part.length;
  // Ограничиваем степень до выделения памяти под BigInt.
  if (Math.abs(shift)>1500) throw new RangeError(OVERFLOW);
  return shift >= 0 ? ratio(digits*10n**BigInt(shift)) : ratio(digits,10n**BigInt(-shift));
}
function combine(left,op,right) {
  const {n:a,d:b}=exact(left), {n:c,d}=exact(right);
  if (op==='*') return ratio(a*c,b*d);
  if (op==='/') return ratio(a*d,b*c);
  return ratio(a*d+(op==='+' ? c : -c)*b,b*d);
}

// При переходе к Math избегаем Infinity / Infinity и не выдаём потерю
// слишком малого числа за настоящий ноль.
function real(value) {
  if (typeof value === 'number') return finite(value);
  let {n,d}=value;
  if (!n) return 0;
  const sign=n<0n?-1:1;
  if (n<0n) n=-n;
  const shift=20+String(d).length-String(n).length;
  const digits=shift>=0 ? n*10n**BigInt(shift)/d : n/(d*10n**BigInt(-shift));
  const result=Number(String(digits)+'e'+(-shift));
  if (!result) throw new RangeError('underflow');
  return sign*finite(result);
}
function powerOf(base,exponent) {
  const {n:a,d:b}=exact(base), {n:c,d}=exact(exponent);
  if (!a && c<0n) throw new RangeError(ERR_DIV_MESS);
  // Дробный показатель может округлиться до целого при переводе в Number.
  if (a<0n && d!==1n) throw new RangeError(DOMAIN);
  // Number теряет чётность целых за границей MAX_SAFE_INTEGER.
  if (d===1n && a===-b) return ratio(c%2n ? -1n : 1n);
  if (d===1n && (c<0n?-c:c)*BigInt(Math.max(String(a).length,String(b).length))<=1500n)
    return c<0n ? ratio(b**(-c),a**(-c)) : ratio(a**c,b**c);
  const magnitude = d===1n && a<0n ? -real(base) : real(base);
  const sign = d===1n && a<0n && c%2n ? -1 : 1;
  const result=finite(sign*Math.pow(magnitude,real(exponent)));
  if (!result && a) throw new RangeError('underflow');
  return exact(result);
}
function operate(op,value) {
  if (op==='x^2') return powerOf(value,2);
  if (op==='x^-1') return combine(1,'/',value);
  if (op==='x!') {
    const {n,d}=exact(value);
    if (n<0n || d!==1n) throw new RangeError(DOMAIN);
    if (n>170n) throw new RangeError(OVERFLOW);
    let result=1n;
    for(let i=2n;i<=n;i++) result*=i;
    return ratio(result);
  }
  if (['sin','cos','ctg'].includes(op)) return exact(finite(trig(op,value)));
  return exact(finite(scientific[op](real(value))));
}

// Поле value в старых записях — число. Новые записи дополнительно
// хранят дробь строками, поскольку JSON не поддерживает BigInt.
function storedValue(row) {
  const parts=row.ratio;
  if (Array.isArray(parts) && parts.length===2 && parts.every(p=>typeof p==='string' && /^-?\d{1,1500}$/.test(p))) {
    try {
      const q=ratio(BigInt(parts[0]),BigInt(parts[1]));
      if (real(q)===row.value) return q;
    } catch (_) { /* Для повреждённой дроби остаётся старое значение. */ }
  }
  return exact(row.value);
}
function literalOf(value) {
  const {n,d}=exact(value);
  const text=String(real(value));
  const candidate=exact(text);
  if (candidate.n===n && candidate.d===d) return text;
  if (d===1n) return String(n);
  return '('+n+'/'+d+')';
}

// Проверка и вычисление используют одну грамматику. В режиме проверки
// проходим те же ветви, но не выполняем математических операций.
function calculate(source, previous, check = false, powers = null) {
  let pos = 0;
  function fail() {
    throw new SyntaxError(pos === source.length ? 'incomplete' : 'invalid');
  }
  function take(symbol) {
    if (!source.startsWith(symbol, pos)) return false;
    pos += symbol.length;
    return true;
  }
  function group(angle) {
    if (!take('(')) fail();
    const n = sum();
    if (angle && (take('deg') || take('rad'))) angle.unit = source.slice(pos-3,pos);
    if (!take(')')) fail();
    return n;
  }
  function atom() {
    if (take('@')) return previous;
    if (take('π')) return check ? 0 : exact(Math.PI);
    if (source[pos] === '(') return group();
    if (/[a-z√]/.test(source.charAt(pos))) {
      const name = /^[a-z]+|^√/.exec(source.slice(pos))[0];
      const fn = name === '√' ? 'sqrt' : name;
      if (!functionNames.includes(fn)) {
        if (pos + name.length === source.length && functionNames.some(x => x.startsWith(name))) pos = source.length;
        fail();
      }
      pos += name.length;
      const angle = ['sin','cos','ctg'].includes(fn) ? {} : null;
      const n = fn === 'sqrt' && source[pos] !== '(' ? atom() : group(angle);
      return check ? 0 : angle?.unit ? exact(finite(trig(fn,n,angle.unit === 'deg'))) : operate(fn,n);
    }
    const match = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(pos));
    if (!match) {
      if (source.slice(pos) === '.') pos++;
      fail();
    }
    pos += match[0].length;
    if (/^[eE][+-]?$/.test(source.slice(pos))) {
      pos = source.length;
      fail();
    }
    return check ? 0 : exact(match[0]);
  }
  function power(term) {
    if (take('-')) {
      if (source[pos] === '-') fail();
      const operand=power(term);
      return check ? 0 : combine(0,'-',operand);
    }
    let base = atom();
    if (take('!') && !check) base = operate('x!',base);
    const percent = take('%');
    if (percent && !check) base = combine(base,'/',100);
    if (!take('^')) {
      // Процент относится к слагаемому в (2^3)%, но к показателю в 2^3%.
      if (term) term.relative = percent;
      return base;
    }
    // Те же границы показателя используем для отрисовки, включая незавершённый ввод.
    const start = pos - 1;
    let exponent;
    try { exponent = power(); }
    finally { if (powers) powers.set(start, pos); }
    if (check) return 0;
    return powerOf(base,exponent);
  }
  function product() {
    const term = {relative:false};
    let n = power(term);
    let relative = term.relative;
    while (pos < source.length) {
      if (/^(deg|rad)\)/.test(source.slice(pos))) break;
      const dividing = take('/');
      if (!dividing && !take('*')) {
        // Смежные группы, константы и функции означают умножение.
        const next = source[pos];
        if (!/[π(√a-z@]/.test(next) &&
            !(/[)π!%@]/.test(source[pos-1]) && /[\d.]/.test(next))) break;
      }
      const rhs = power();
      if (!check) n = combine(n, dividing ? '/' : '*',rhs);
      relative = false;
    }
    return {n, relative};
  }
  function sum() {
    let {n} = product();
    while (pos < source.length) {
      const sub = take('-');
      if (!sub && !take('+')) break;
      const rhs = product();
      if (!check) {
        const amount = rhs.relative ? combine(n,'*',rhs.n) : rhs.n;
        n = combine(n,sub ? '-' : '+',amount);
      }
    }
    return n;
  }
  const value = sum();
  if (pos !== source.length) fail();
  return value;
}

function syntax(source) {
  if (!source) return 'empty';
  if (source.length > 1024) return 'invalid';
  try {
    calculate(source, previous, true);
    return 'ready';
  } catch (e) {
    if (e instanceof SyntaxError) return e.message;
    if (e instanceof RangeError) return 'invalid';
    throw e;
  }
}

const angleButton = document.querySelector('#additionalOper button:first-child');
let degrees = false;
angleButton.onclick = function() {
  degrees = !degrees;
  this.dataset.label = degrees ? 'degrees' : 'radians';
  this.setAttribute('aria-label', t(this.dataset.label));
  this.textContent = degrees ? 'deg' : 'rad';
  if (state === 'input') refresh();
  else saveDraft();
};

function trig(op, value, inDegrees = degrees) {
  // Убираем полные обороты до потери младших разрядов в Number.
  const {n,d} = exact(value);
  const remainder = inDegrees ? n % (360n*d) : n;
  const x = inDegrees ? real(ratio(remainder,d)) * Math.PI / 180 : real(value);
  if (!x && remainder) throw new RangeError('underflow');
  const quarter = x / (Math.PI / 2);
  const onAxis = Number.isSafeInteger(quarter);
  const sin = onAxis && quarter % 2 === 0 ? 0 : Math.sin(x);
  const cos = onAxis && quarter % 2 !== 0 ? 0 : Math.cos(x);
  if (op === 'sin') return sin;
  if (op === 'cos') return cos;
  if (sin === 0) throw new RangeError(DOMAIN);
  return cos / sin;
}

function logarithm(n, fn) {
  if (n <= 0) throw new RangeError(DOMAIN);
  return fn(n);
}

const scientific = {
  sqrt: Math.sqrt,
  lg: n => logarithm(n, Math.log10),
  ln: n => logarithm(n, Math.log)
};

const functionNames = ['sin','cos','ctg','sqrt','ln','lg'];
const equal = document.querySelector('.equal');
const precision = document.querySelector('#precision');
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('calc.' + key)) ?? fallback; }
  catch (_) { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem('calc.' + key, JSON.stringify(value)); }
  catch (_) { return false; }
  return true;
}
// Основное хранилище по-прежнему calc.history. WebView может завершиться
// до сброса изменений на диск. Сверяем запись при следующем запуске.
const pendingHistory = window.CalcPendingHistory;
const savedPlaces = String(read('precision', ''));
const pendingPlaces = pendingHistory?.loadPrecision?.();
precision.value = pendingPlaces ?? savedPlaces;
if (pendingPlaces != null) {
  if (pendingPlaces === savedPlaces) pendingHistory.stagePrecision(null);
  else save('precision', pendingPlaces);
}

// Пока доступна отмена, обе части лежат в одной атомарной записи.
// Без резервной копии сохраняется прежний формат массива.
let journal = read('history', []);
if (pendingHistory) {
  const snapshot = pendingHistory.load();
  if (snapshot === JSON.stringify(journal)) pendingHistory.stage(null);
  else if (snapshot) {
    try {
      const restored = JSON.parse(snapshot);
      if (Array.isArray(restored) || Array.isArray(restored?.entries)) {
        journal = restored;
        save('history', journal);
      }
    } catch (_) { /* Повреждённая отложенная запись не заменяет журнал. */ }
  }
}
function validRows(rows) {
  return Array.isArray(rows) ? rows.filter(row => row && typeof row.formula === 'string' && Number.isFinite(row.value)) : [];
}
let entries = validRows(Array.isArray(journal) ? journal : journal?.entries);
let cleared = validRows(journal?.cleared);
journal = null;
let lastFormula = '', lastError = '';

// Храним точное значение отдельно от округлённой строки на экране.
let expression = '', previous = 0, previousLabel = '', state = 'input';
let draftReady = false;
function saveDraft() {
  if (!draftReady || !window.CalcDraft) return;
  const {n,d} = exact(expression.includes('@') ? previous : 0);
  const data = {
    expression, state, n:String(n), d:String(d), degrees,
    formula:state === 'result' ? lastFormula : '', lastError,
    mode, values:fields.map(f=>normalize(f.value)), field:fields.indexOf(activeField)
  };
  const json = JSON.stringify({...data, bases:converter.snapshot()});
  // При очень длинном вводе сохраняем остальные поля в пределах лимита Bundle.
  window.CalcDraft.update(json.length <= 16384 ? json : JSON.stringify(data));
}
function label() {
  if (!expression.includes('@')) return expression;
  const literal = literalOf(previous);
  const saved = literal.startsWith('-') && expression !== '@' ? '(' + literal + ')' : literal;
  return expression.replaceAll('@', saved);
}
function fitDisplay() {
  for (const line of [formulaLine, resultLine]) {
    line.style.fontSize = '';
    if (state === 'error' || !line.textContent || !line.clientWidth) continue;
    if (line.scrollWidth > line.clientWidth) {
      const size = parseFloat(getComputedStyle(line).fontSize);
      const width = line.clientWidth;
      const spacing = line.textContent.length * 2;
      const ratio = (width - spacing - 1) / (line.scrollWidth - spacing);
      line.style.fontSize = Math.min(size, Math.max(12, size * ratio)) + 'px';
      line.scrollLeft = line.scrollWidth;
    }
  }
}
window.addEventListener('resize', fitDisplay);
document.fonts.ready.then(fitDisplay);

let noticeTimer, copyRequest = 0;
function dismissCopy() {
  copyRequest++;
  clearTimeout(noticeTimer);
  document.querySelector('#copyPercent use[href="#ph-check"]')?.setAttribute('href','#ph-copy');
  document.querySelector('.copyNotice.visible')?.classList.remove('visible');
}

function display(value, mode, formula = '', validity) {
  dismissCopy();
  state = mode;
  equal.disabled = mode !== 'input' || (validity ?? syntax(expression)) !== 'ready';
  text.classList.remove('preview');
  text.classList.toggle('error', mode === 'error');
  const result = mode === 'result';
  if (mode === 'error') {
    lastError = value;
    formulaLine.textContent = t(value);
  }
  else {
    renderFormula(formulaLine, result ? formula : value || '0', result);
    if (result && formula) formulaLine.append(' =');
  }
  resultLine.textContent = result ? value : '';
  setCopyTarget(resultLine, result);
  if (result) lastFormula = formula;
  if (!equal.disabled && !/^-?\d+\.?\d*(?:[eE][+-]?\d+)?$/.test(expression)) {
    try {
      resultLine.textContent = formatNumber(calculate(expression, previous));
      text.classList.add('preview');
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
    }
  }
  fitDisplay();
  saveDraft();
}
function clearEntry() {
  expression = '';
  display('', 'input');
}
clearEntry();

function refresh() {
  display(label(), 'input');
}
function edit(next) {
  const validity = syntax(next);
  if (validity === 'invalid') return;
  expression = next;
  display(label(), 'input', '', validity);
}
function toggleSign() {
  if (state === 'error') clearEntry();
  if (expression === '@') return useValue(combine(0,'-',previous));
  let i = expression.length;
  while (i && /[!%]/.test(expression[i-1])) i--;
  if (expression[i-1] === ')') {
    let depth = 0;
    do {
      const c = expression[--i];
      if (c === ')') depth++;
      if (c === '(') depth--;
    } while (i && depth);
    while (i && /[a-z√]/.test(expression[i-1])) i--;
  } else if (expression[i-1] === 'π') {
    i--;
  } else {
    const number = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.exec(expression.slice(0,i));
    if (number) i -= number[0].length;
  }
  const prefix = expression.slice(0,i);
  // Минус на стыке множителей не должен превратиться в вычитание.
  if (/[\d.)π!%]$/.test(prefix) && i < expression.length) {
    const factor = expression.slice(i);
    return edit(prefix + '(-' + factor + ')');
  }
  const negative = /(?:^|[+*/^(\-])-$/.test(prefix);
  edit((negative ? prefix.slice(0,-1) : prefix + '-') + expression.slice(i));
}

function input(key) {
  if (key === 'sign') return toggleSign();
  const operator = /^[+*/^-]$/.test(key);
  let src = state === 'error' ? '' : expression;
  if (state === 'result' && !operator && !['%', '!', ')'].includes(key)) src = '';
  if (operator && !/[eE][+-]?$/.test(src)) {
    const unary = /(?:^|[+*/^(\-])-$/.test(src);
    const binary = /[+*/^-]$/.test(src) && !unary;
    if (unary) {
      if (key === '-' || !/[+*/^-]-$/.test(src)) return;
      src = src.slice(0,-2);
    } else if (binary && key !== '-') {
      src = src.slice(0,-1);
    }
  }
  if (key === '.' && /\d[eE][+-]?\d*$/.test(src)) return;
  if (key === '.' && !/\d$/.test(src)) {
    if (src.endsWith('.')) return;
    src += '0';
  }
  edit(src + key);
}

// Число для продолжения вычислений остаётся в previous без округления.
const raised = '⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺⁽⁾';
const plain = '0123456789-+()';
const superscript = s => s.replace(/[0-9+()-]/g, c => raised[plain.indexOf(c)]);
function mathText(s) {
  return s.replaceAll('*','×').replaceAll('/','÷').replaceAll('-','−');
}

// Округляем десятичную дробь один раз, прямо перед выводом. При переводе
// в Number до округления, например, 1e-323 превращается в 9.8813…e-324.
function formatNumber(value) {
  const {n,d} = exact(value);
  if (!n) return '0';
  real(value); // Проверяем диапазон, в том числе для предпросмотра.
  const a = n < 0n ? -n : n;
  const sign = n < 0n ? '−' : '';
  const places = precision.value === '' ? 2 : Number(precision.value);
  let order = String(a).length - String(d).length;
  if (order >= 0 ? a < d*10n**BigInt(order) : a*10n**BigInt(-order) < d) order--;

  function rounded(shift) {
    const top = a * 10n**BigInt(Math.max(shift,0));
    const bottom = d * 10n**BigInt(Math.max(-shift,0));
    return (2n*top+bottom)/(2n*bottom);
  }
  function decimalText(integer, count) {
    if (!count) return String(integer);
    const digits = String(integer).padStart(count+1,'0');
    const tail = digits.slice(-count).replace(/0+$/,'');
    return digits.slice(0,-count) + (tail ? i18n.number('.'+tail) : '');
  }

  if (order < -6 || order >= 12) {
    let mantissa = rounded(places-order);
    if (mantissa >= 10n**BigInt(places+1)) {
      mantissa /= 10n;
      order++;
    }
    return sign + decimalText(mantissa,places) + '×10' + superscript(String(order));
  }
  // Ненулевые числа, которые иначе выглядели бы как ноль, показываем подробнее.
  const count = rounded(places) ? places : 6-order;
  return sign + decimalText(rounded(count),count);
}

// Границы вложенных степеней сообщает сам парсер. В DOM попадает только текст.
function renderFormula(line, source, spaced = false) {
  const powers = new Map();
  source = source.replace(/ (deg|rad)\)/g,'$1)');
  try { calculate(source, previous, true, powers); }
  catch (e) { if (!(e instanceof SyntaxError || e instanceof RangeError)) throw e; }
  function visualRun(run) {
    return i18n.number(mathText(run).replace(/(\d*\.?\d+)[eE]([+−]?\d+)/g,
      (match,m,e) => {
        const value = m+'×10'+superscript(e.replace('−','-').replace(/^\+/,''));
        // Не выдаём деление на одно число за деление с последующим умножением.
        return match === run.trim() && !powers.size ? value : '('+value+')';
      }));
  }
  function append(parent, start, end) {
    let run = '';
    for (let i=start; i<end; i++) {
      const c = source[i];
      if (c === '^') {
        parent.append(visualRun(run));
        run = '';
        const stop = powers.get(i) ?? end;
        const sup = document.createElement('sup');
        if (stop === i+1) sup.textContent = '□';
        else append(sup,i+1,stop);
        parent.append(sup);
        i = stop-1;
      } else {
        if (/^(deg|rad)\)/.test(source.slice(i))) run += ' ';
        if (spaced && /[+*/-]/.test(c) && /[\d.)π!%]/.test(source.charAt(i-1))) run += ' '+c+' ';
        else run += c;
      }
    }
    if (run) parent.append(visualRun(run));
  }
  line.replaceChildren();
  append(line,0,source.length);
}

function useValue(value, formula = '') {
  previous = value;
  previousLabel = formatNumber(value);
  expression = '@';
  display(previousLabel, 'result', formula);
}
function evaluate(op) {
  if (state === 'error' || (!op && state === 'result') || syntax(expression) !== 'ready') return;
  try {
    const n = calculate(expression, previous);
    const value = op ? operate(op,n) : n;
    let formula = label();
    if (op) {
      const unit = ['sin','cos','ctg'].includes(op) ? (degrees ? ' deg' : ' rad') : '';
      const base = /^\d+\.?\d*$/.test(formula) ? formula : '(' + formula + ')';
      formula = op.startsWith('x') ? base + op.slice(1)
        : op + '(' + formula + unit + ')';
    }
    entries.push({formula, value:real(value), ratio:[String(value.n),String(value.d)], timestamp: Date.now()});
    persistHistory();
    useValue(value, formula);
  } catch (error) {
    if (!(error instanceof RangeError || error instanceof SyntaxError)) throw error;
    const known = [ERR_DIV_MESS, DOMAIN, OVERFLOW, UNDEFINED, 'underflow'];
    display(known.includes(error.message) ? error.message : INVALID, 'error');
  }
}

for (const button of document.querySelectorAll('.num')) button.onclick = () => input(button.dataset.key);
for (const button of document.querySelectorAll('.adBt')) {
  const op = button.dataset.key;
  button.onclick = () => {
    if (op === 'pi') input('π');
    else if (op === 'x^y') input('^');
    else if (functionNames.includes(op) && (state === 'error' || !expression || /[+*/^(\-]$/.test(expression))) {
      edit((state === 'error' ? '' : expression) + op + '(');
    } else evaluate(op);
  };
}
equal.onclick = () => evaluate();
document.querySelector('.clr').onclick = clearEntry;
function backspace() {
  if (state !== 'input') return clearEntry();
  expression = expression.replace(/(?:sin|cos|ctg|sqrt|ln|lg)\($|.$/, '');
  if (expression === '@') useValue(previous);
  else refresh();
}
document.querySelector('.backSpace').onclick = backspace;

let historySaved = true;
const undo = document.querySelector('#undo');
function persistHistory(next = entries, backup = cleared) {
  const snapshot = backup.length ? {entries:next, cleared:backup} : next;
  historySaved = save('history',snapshot);
  if (page === 'journal') menuTitle.textContent = t(historySaved ? 'journal' : 'session');
  if (!historySaved) return false;
  pendingHistory?.stage(JSON.stringify(snapshot));
  entries = next;
  cleared = backup;
  return true;
}
function renderHistory() {
  undo.disabled = !cleared.length;
  hysBoard.replaceChildren();
  // Дату определяем при показе, в текущем часовом поясе устройства.
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const dateFormat = new Intl.DateTimeFormat(i18n.locale, {dateStyle: 'medium'});
  const timeFormat = new Intl.DateTimeFormat(i18n.locale, {hour: '2-digit', minute: '2-digit'});
  const stamp = row => Number.isFinite(row.timestamp) && Math.abs(row.timestamp) <= 8.64e15
    ? row.timestamp : -Infinity;
  const newest = entries.slice().reverse().sort((a,b) => stamp(b) - stamp(a));
  let lastDay;
  for (const entry of newest) {
    const date = stamp(entry) === -Infinity ? null : new Date(entry.timestamp);
    const day = date?.toDateString() ?? null;
    if (day !== lastDay) {
      const heading = document.createElement('h2');
      heading.className = 'historyDate';
      heading.textContent = !date ? t('undated') : day === today.toDateString() ? t('today')
        : day === yesterday.toDateString() ? t('yesterday') : dateFormat.format(date);
      hysBoard.append(heading);
      lastDay = day;
    }
    const row = document.createElement('div');
    row.className = 'historyRow';
    const reuse = document.createElement('button');
    renderFormula(reuse,entry.formula);
    reuse.append(' = ' + formatNumber(storedValue(entry)));
    reuse.onclick = () => {
      if (!Number.isFinite(entry.value)) return;
      if (state === 'input' && expression && /[+*/^(\-]$/.test(expression)) {
        const literal = literalOf(storedValue(entry));
        edit(expression + (entry.value < 0 ? '(' + literal + ')' : literal));
      } else useValue(storedValue(entry));
      navigate('calculator');
    };
    const remove = document.createElement('button');
    remove.setAttribute('aria-label',t('remove'));
    remove.append(document.querySelector('.hysClr .icon').cloneNode(true));
    remove.onclick = () => {
      entries.splice(entries.indexOf(entry),1);
      renderHistory();
      persistHistory();
    };
    row.append(reuse);
    if (date) {
      const time = document.createElement('time');
      time.dateTime = date.toISOString();
      time.textContent = timeFormat.format(date);
      row.append(time);
    }
    row.append(remove);
    hysBoard.append(row);
  }
}
document.querySelector('.hysClr').onclick = () => {
  if (entries.length && persistHistory([],entries)) renderHistory();
};
undo.onclick = () => {
  // Две непересекающиеся части меняем одним действием, повторная отмена невозможна.
  if (cleared.length && persistHistory(cleared.concat(entries),[])) renderHistory();
};

const menu = document.querySelector('#appMenu');
const percentCalc = document.querySelector('#percentCalc');
const fields = [document.querySelector('#number'), document.querySelector('#percent')];
const result = document.querySelector('#result');
const copyPercent = document.querySelector('#copyPercent');
const modes = document.querySelectorAll('.percentModes button');
let activeField = fields[0], mode = 'of', percentValue;
function selectField(field) {
  activeField = field;
  for (const f of fields) {
    f.classList.toggle('selected', f === field);
    f.labels[0].classList.toggle('selected', f === field);
  }
  saveDraft();
}
function updatePercent() {
  saveDraft();
  dismissCopy();
  percentValue = null;
  copyPercent.disabled = true;
  setCopyTarget(result, false);
  result.value = '';
  const values = fields.map(f => normalize(f.value));
  if (values.some(value => !/^-?(?:\d+\.?\d*|\.\d+)$/.test(value))) return;
  try {
    const [a,b] = values.map(value => exact(value));
    const value = mode === 'of' ? combine(combine(a,'/',100),'*',b)
      : mode === 'ratio' ? combine(combine(a,'/',b),'*',100)
      : combine(combine(combine(b,'-',a),'/',a),'*',100);
    real(value);
    percentValue = value;
    result.value = formatNumber(value) + (mode === 'of' ? '' : '%');
    copyPercent.disabled = false;
    setCopyTarget(result, true);
  } catch (e) {
    result.value = t(e.message === ERR_DIV_MESS ? 'division' : e.message) || t('invalid');
  }
}
function translateFields() {
  const keys = {of: ['percent','number'], ratio: ['part','total'], change: ['original','newValue']};
  fields.forEach((field, i) => {
    field.labels[0].textContent = t(keys[mode][i]);
    field.value = i18n.number(normalize(field.value));
  });
}
function chooseMode(name) {
  mode = name;
  translateFields();
  for (const b of modes) b.setAttribute('aria-pressed', b.dataset.mode === name);
  selectField(fields[0]);
  updatePercent();
}
for (const b of modes) b.onclick = () => chooseMode(b.dataset.mode);
for (const f of fields) f.onfocus = f.onclick = () => selectField(f);
chooseMode(mode);
function percentInput(key) {
  let s = normalize(activeField.value);
  if (key === 'sign' || key === '-') s = s.startsWith('-') ? s.slice(1) : '-' + s;
  else if (key === 'Backspace') s = s.slice(0,-1);
  else if (key === '.' && (!s || s === '-')) s += '0.';
  else s += key;
  if (!/^-?\d*\.?\d*$/.test(s) || s.length > 512) return;
  activeField.value = i18n.number(s);
  activeField.scrollLeft = activeField.scrollWidth;
  updatePercent();
}
for (const b of document.querySelectorAll('.perBtn')) b.onclick = () => percentInput(b.dataset.key);
document.querySelector('.perBack').onclick = () => percentInput('Backspace');
document.querySelector('.cl').onclick = () => {
  for (const f of fields) f.value = '';
  chooseMode(mode);
};
const haptic = document.querySelector('#haptic');
haptic.checked = window.CalcHaptics?.enabled?.() ?? (read('haptic', true) !== false);
haptic.onclick = event => {
  if (window.CalcHaptics?.setEnabled) window.CalcHaptics.setEnabled(haptic.checked);
  else save('haptic', haptic.checked);
  pulse(event);
};
function pulse(event) {
  if (event.isTrusted && haptic.checked) window.CalcHaptics?.tick();
}
// Один источник отклика для обычных кнопок. Для label учитываем только
// активацию связанного input. Для копирования ждём подтверждения записи.
document.addEventListener('click', event => {
  const target = event.target.closest('button, input[type=radio], #number, #percent');
  if (target && target !== copyPercent && !target.disabled && !target.closest('[inert]')) pulse(event);
}, true);
precision.addEventListener('change', pulse);

function setCopyTarget(element, ready) {
  element.tabIndex = ready ? 0 : -1;
  if (ready) {
    element.setAttribute('role','button');
    element.setAttribute('aria-label', t('copy') + ' ' + element.textContent);
  } else {
    element.removeAttribute('role');
    element.removeAttribute('aria-label');
  }
}
function copyResult(event) {
  const fromPercent = event.currentTarget !== resultLine;
  const number = fromPercent ? percentValue : state === 'result' ? previous : null;
  if (number == null) return;
  return copyValue(event, formatNumber(number), fromPercent ? copyPercent : resultLine);
}
async function copyValue(event, value, target) {
  dismissCopy();
  const request = copyRequest;
  const notice = target.nextElementSibling;
  try {
    await navigator.clipboard.writeText(value);
  } catch (_) {
    const fallback = document.createElement('textarea');
    fallback.readOnly = true;
    fallback.value = value;
    fallback.style.cssText = 'position:fixed;opacity:0;pointer-events:none;user-select:text';
    document.body.append(fallback);
    try {
      fallback.select();
      if (!document.execCommand('copy')) return;
    } catch (_) {
      return;
    } finally {
      fallback.remove();
    }
  }
  pulse(event);
  if (request !== copyRequest) return;
  notice.textContent = t('copied');
  notice.classList.add('visible');
  if (target === copyPercent) copyPercent.querySelector('use').setAttribute('href','#ph-check');
  noticeTimer = setTimeout(dismissCopy,1200);
}
function bindCopy(el, copy) {
  el.onclick = copy;
  el.onkeydown = event => {
    if (el.getAttribute('role') === 'button' && ['Enter',' '].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) copy(event);
    }
  };
}
copyPercent.onclick = copyResult;
bindCopy(resultLine, copyResult);
bindCopy(result, copyResult);

// Целые числа обрабатываем отдельно от выражения и точности калькулятора.
const converter = (() => {
  const from = document.querySelector('#baseFrom');
  const to = document.querySelector('#baseTo');
  const field = document.querySelector('#baseInput');
  const output = document.querySelector('#baseResult');
  const keys = document.querySelectorAll('#converter [data-key]');
  const digits = {2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^[0-9]+$/, 16: /^[0-9A-F]+$/};
  const prefix = {2:'0b', 8:'0o', 10:'', 16:'0x'};
  let source = '', number = null, converted = '';

  function render() {
    dismissCopy();
    const unsigned = source.replace(/^-/, '');
    number = unsigned ? BigInt(prefix[from.value] + unsigned) : null;
    if (number !== null && source.startsWith('-')) number = -number;
    converted = number === null ? '' : number.toString(Number(to.value)).toUpperCase();
    field.textContent = mathText(source);
    output.textContent = mathText(converted);
    setCopyTarget(output, converted !== '');
    field.scrollLeft = field.scrollWidth;
    output.scrollLeft = output.scrollWidth;
    saveDraft();
  }
  function updateKeys() {
    for (const button of keys) {
      const key = button.dataset.key;
      if (key.length === 1) button.disabled = !digits[from.value].test(key);
    }
  }
  function input(key) {
    if (key === 'clear' || key === 'Delete') source = '';
    else if (key === 'Backspace') source = source.slice(0,-1);
    else if (key === 'sign' || key === '-') source = source.startsWith('-') ? source.slice(1) : '-' + source;
    else if (key === 'swap') {
      [from.value, to.value] = [to.value, from.value];
      source = converted;
      updateKeys();
    } else if (key.length === 1 && digits[from.value].test(key.toUpperCase())) {
      source += key.toUpperCase();
    } else return;
    render();
  }
  for (const button of keys) button.onclick = () => input(button.dataset.key);
  updateKeys();
  from.onchange = event => {
    // Сохраняем введённые цифры. Если они недопустимы, переводим исходное
    // число целиком, не отбрасывая отдельные разряды.
    if (number !== null && !digits[from.value].test(source.replace(/^-/, ''))) {
      source = number.toString(Number(from.value)).toUpperCase();
    }
    updateKeys();
    render();
    pulse(event);
  };
  to.onchange = event => {
    render();
    pulse(event);
  };
  field.onbeforeinput = field.ondrop = event => event.preventDefault();
  function paste(value) {
    const raw = value.trim().replace(/^−/, '-').toUpperCase();
    if (!digits[from.value].test(raw.replace(/^-/, ''))) return;
    source = raw;
    render();
  }

  // WebView при начале прокрутки присылает pointercancel. Учитываем и
  // браузеры, в которых после перетаскивания всё же приходит click.
  let start, dragged = false;
  output.onpointerdown = event => {
    start = {x:event.clientX, y:event.clientY, left:output.scrollLeft};
    dragged = false;
  };
  output.onpointermove = event => {
    if (start && Math.hypot(event.clientX-start.x, event.clientY-start.y) > 6) dragged = true;
  };
  output.onpointercancel = () => { dragged = true; start = null; };
  output.onpointerup = () => {
    if (start && start.left !== output.scrollLeft) dragged = true;
    start = null;
  };
  bindCopy(output, event => {
    if (!converted || (event.type === 'click' && dragged)) return;
    return copyValue(event, converted, output);
  });
  window.addEventListener('calc-language', () => setCopyTarget(output, converted !== ''));
  function restore([a,b,value]) {
    if (!Object.hasOwn(digits,a) || !Object.hasOwn(digits,b)) return;
    if (value && value !== '-' && !digits[a].test(value.replace(/^-/,'') )) return;
    from.value = a;
    to.value = b;
    source = value;
    updateKeys();
    render();
  }
  return {input, paste, restore, snapshot:()=>[from.value,to.value,source]};
})();

precision.onchange = () => {
  pendingHistory?.stagePrecision?.(precision.value);
  save('precision',precision.value);
  previousLabel = formatNumber(previous);
  if (state === 'result') useValue(previous,lastFormula);
  else if (state === 'input') refresh();
  updatePercent();
};

const menuTitle = menu.querySelector('h1');
const menuBack = menu.querySelector('.menuClose');
const pages = menu.querySelectorAll('.menuPage');
const workspace = document.querySelectorAll('.app > .appHeader, #ioBoard, #numBlock');
let page = 'calculator';
let directHistory = false;

function translateMenu() {
  const root = page === 'grid' || page === 'journal';
  menuTitle.textContent = t(page === 'grid' ? 'menu' : page === 'journal' && !historySaved ? 'session' : page);
  menuBack.querySelector('use').setAttribute('href',root ? '#ph-x' : '#ph-arrow-left');
  menuBack.setAttribute('aria-label', t(root ? 'close' : 'back'));
}

// Меняется только представление. Не сбрасываем ввод, выбранное поле или точное значение.
window.addEventListener('calc-language', () => {
  if (menu.classList.contains('menuActive')) translateMenu();
  if (state === 'error') display(lastError, 'error');
  else if (state === 'result') useValue(previous, lastFormula);
  else refresh();
  translateFields();
  updatePercent();
  if (page === 'journal') renderHistory();
});

function navigate(next, direct = false) {
  dismissCopy();
  const app = menu.parentElement;
  app.toggleAttribute('data-from-tool', page === 'percentCalc' || page === 'converter');
  app.dataset.screen = next;
  page = next;
  directHistory = direct;
  const main = next === 'calculator';
  const percent = next === 'percentCalc';
  const inMenu = !main && !percent && next !== 'converter';
  if (inMenu) {
    for (const section of pages) section.hidden = section.id !== next;
    translateMenu();
    document.getElementById(next).scrollTop = 0;
    if (next === 'journal') {
      renderHistory();
      hysBoard.scrollTop = 0;
    }
  }
  menu.inert = !inMenu;
  menu.classList.toggle('menuActive', inMenu);
  percentCalc.classList.toggle('percAct', percent);
  for (const el of workspace) el.inert = !main;
  adOp.inert = !main || !adOp.classList.contains('adActive');
  window.CalcNavigation?.overlay(!main);
}

function goBack() {
  if (page !== 'calculator') navigate(page === 'grid' || directHistory ? 'calculator' : 'grid');
}
window.addEventListener('calc-back', goBack);
document.querySelector('.openActive').onclick = () => navigate('grid');
document.querySelector('.jur').onclick = () => navigate('journal', true);
menuBack.onclick = goBack;
document.querySelector('.clsPerc').onclick = goBack;
document.querySelector('#converter .appHeader button').onclick = goBack;
for (const button of menu.querySelectorAll('[data-page]')) {
  button.onclick = () => navigate(button.dataset.page);
}
let selectedPanelButton;
for (const button of document.querySelectorAll('.panBtn')) {
  button.addEventListener('click', () => {
    if (selectedPanelButton) selectedPanelButton.style.color = WHITE;
    selectedPanelButton = button === selectedPanelButton || button === adBtn ? null : button;
    if (selectedPanelButton) selectedPanelButton.style.color = GREEN;
  });
}
const adOp = document.querySelector('#additionalOper');
const adBtn = document.querySelector('.adBtn');
adBtn.onclick = () => {
  const open = adOp.classList.toggle('adActive');
  adOp.inert = !open;
  adBtn.setAttribute('aria-expanded',open);
  adBtn.style.color = open ? GREEN : WHITE;
};
function numericLiteral(s) {
  return normalize(s).replace(/^(-?[\d.]+)\*10\^(-?\d+)$/, '$1e$2');
}
function normalize(s) {
  return s.replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-').replaceAll(',','.')
    .replaceAll('↑','^').replaceAll('pi','π')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺⁽⁾]+/g, group =>
      '^' + [...group].map(c => plain[raised.indexOf(c)]).join(''));
}
// В текстовом буфере простые степени остаются надстрочными.
// Для дробных и вложенных показателей стрелка сохраняет границы степени.
function copyMath(node) {
  return Array.from(node.childNodes, child => {
    if (child.nodeType === Node.TEXT_NODE) return child.data;
    const value = copyMath(child);
    if (child.nodeName !== 'SUP') return value;
    if (/^−?\d+$/.test(value)) return superscript(value.replace('−','-'));
    if (/^\([−+0-9]+\)$/.test(value)) return superscript(value.replaceAll('−','-'));
    return '↑'+value;
  }).join('');
}
formulaLine.addEventListener('copy', e => {
  const selection = getSelection();
  if (!selection.rangeCount || selection.isCollapsed) return;
  e.preventDefault();
  const part = selection.getRangeAt(0).cloneContents();
  e.clipboardData.setData('text/plain',copyMath(part).replace(/\s*=$/,''));
});
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return;
  const key = normalize(e.key);
  if (key === 'Escape') {
    if (page !== 'calculator') goBack();
    else if (!adOp.inert) adBtn.click();
    else clearEntry();
  } else if (page === 'converter') {
    if (!/^[0-9a-fA-F-]$/.test(key) && key !== 'Backspace' && key !== 'Delete') return;
    converter.input(key);
  } else if (page !== 'calculator' && page !== 'percentCalc') return;
  else if (page === 'percentCalc') {
    if (/^[\d.-]$/.test(key) || key === 'Backspace') percentInput(key);
    else if (key === 'Enter') selectField(fields[1-fields.indexOf(activeField)]);
    else return;
  } else if (key === '=' || key === 'Enter') evaluate();
  else if (key === 'Backspace') backspace();
  else if (key === 'Delete') clearEntry();
  else if (/^[\d.+*/^()π!%√a-zE-]$/.test(key)) input(key);
  else return;
  e.preventDefault();
});
// Нативное меню вставки доступно по долгому нажатию. Текст меняется
// только через валидатор, даже если WebView предлагает редактирование.
formulaLine.addEventListener('beforeinput', e => e.preventDefault());
formulaLine.addEventListener('drop', e => e.preventDefault());
document.addEventListener('paste', e => {
  e.preventDefault();
  if (page === 'converter') return converter.paste(e.clipboardData.getData('text'));
  if (page !== 'calculator' && page !== 'percentCalc') return;
  const clipboard = e.clipboardData.getData('text').trim();
  if (clipboard.length > 1024) return;
  const raw = /×10[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+$/.test(clipboard) ? numericLiteral(clipboard) : normalize(clipboard);
  if (!raw || raw.length > 1024 || /@|[\d.]\s+[\d.]/.test(raw)) return;
  if (page === 'percentCalc') {
    if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(raw)) {
      activeField.value = i18n.number(raw);
      updatePercent();
    }
    return;
  }
  const pasted = raw.replace(/\s/g,'');
  if (/^[+*/^%!-]$/.test(pasted)) return input(pasted);
  const src = state === 'input' || (state === 'result' && /^[+*/^%]/.test(pasted)) ? expression : '';
  edit(src + pasted);
});

// Восстанавливаем только состояние задачи Android, без записи в журнал.
const draft = window.CalcDraft?.load();
if (draft) {
  const saved = JSON.parse(draft);
  if (saved.bases) converter.restore(saved.bases);
  if (saved.degrees) angleButton.click();
  fields.forEach((f,i)=>f.value = i18n.number(saved.values[i]));
  chooseMode(saved.mode);
  selectField(fields[saved.field]);
  previous = ratio(BigInt(saved.n),BigInt(saved.d));
  expression = saved.expression;
  if (saved.state === 'result') useValue(previous,saved.formula);
  else if (saved.state === 'error') display(saved.lastError,'error');
  else refresh();
}
draftReady = true;
