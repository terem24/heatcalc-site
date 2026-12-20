

window.HCVerification = function (input, words = ['ОШИБКА', 'ГОТОВО']) {
    const field = input.parentElement;
    const hint = document.getElementById('auth_code_error');
    const count = input.maxLength;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const view = document.createElement('span');
    view.className = 'hc-code-view';
    view.style.setProperty('--edge', (count - 1) / 2);
    view.setAttribute('aria-hidden', 'true');
    const cells = Array.from({ length: count }, (_, i) => {
        const cell = document.createElement('span');
        cell.className = 'hc-code-cell';
        cell.style.setProperty('--shift', (count - 1) / 2 - i);
        cell.append(document.createElement('span'));
        view.append(cell);
        return cell;
    });
    const result = document.createElement('span');
    result.className = 'hc-code-result';
    view.append(result);
    field.append(view);
    field.classList.add('is-ready');

    let frame, restore;
    function draw() {
        const start = input.selectionStart;
        const end = input.selectionEnd;
        cells.forEach((cell, i) => {
            cell.firstChild.textContent = input.value[i] || '';
            cell.classList.toggle('is-caret', start === end && i === Math.min(start, count - 1));
            cell.classList.toggle('is-selected', start <= i && i < end);
        });
    }

    function edit() {
        cancelAnimationFrame(frame);
        clearTimeout(restore);
        delete field.dataset.result;
        result.replaceChildren();
        draw();
    }

    function reset() {
        input.readOnly = false;
        input.value = '';
        input.removeAttribute('aria-invalid');
        if (hint) hint.textContent = '';
        edit();
    }

    input.addEventListener('input', () => {
        const clean = input.value.replace(/\D/g, '').slice(0, count);
        if (input.value !== clean) input.value = clean;
        if (hint) hint.textContent = '';
        input.removeAttribute('aria-invalid');
        edit();
    });
    input.addEventListener('paste', e => {
        const digits = e.clipboardData?.getData('text').replace(/\D/g, '');
        if (!digits || input.readOnly) return;
        e.preventDefault();
        if (digits.length >= count) input.value = digits.slice(0, count);
        else input.setRangeText(digits, input.selectionStart, input.selectionEnd, 'end');
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    input.addEventListener('click', e => {
        if (input.readOnly || !e.detail) return;
        const rect = view.getBoundingClientRect();
        const i = Math.floor((e.clientX - rect.left) / rect.width * count);
        if (field.dataset.result) input.select();
        else input.setSelectionRange(Math.max(0, i), Math.max(0, i + 1));
        edit();
    });
    input.addEventListener('focus', draw);
    document.addEventListener('selectionchange', () => {
        if (document.activeElement === input) draw();
    });
    input.addEventListener('keydown', e => {
        if (!input.readOnly && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) edit();
    });

    function showResult(ok) {
        edit();
        input.readOnly = ok;
        input.setAttribute('aria-invalid', String(!ok));
        const word = words[Number(ok)];
        const letters = Array.from(word, () => result.appendChild(document.createElement('span')));
        field.dataset.result = ok ? 'pass' : 'fail';

        
        const start = performance.now();
        const symbols = '0Z4U7K3HF2W8RM6X9';
        function tick(now) {
            const elapsed = now - start;
            const step = Math.floor(elapsed / 49);
            letters.forEach((letter, i) => {
                const settled = reduce.matches || elapsed >= 310 + i * 58;
                const glyph = settled ? word[i] : symbols[(step * 5 + i * 7) % symbols.length];
                if (letter.textContent !== glyph) letter.textContent = glyph;
            });
            if (!reduce.matches && elapsed < 310 + (word.length - 1) * 58) {
                frame = requestAnimationFrame(tick);
            }
        }
        tick(start);
        if (!ok) {
            restore = setTimeout(edit, 1450);
            return;
        }
        if (!reduce.matches) return new Promise(resolve => setTimeout(resolve, 820));
    }

    draw();
    return { reset, showResult };
};
