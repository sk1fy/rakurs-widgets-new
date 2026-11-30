// Плашка «Требуется переустановка виджета» — первой строкой в списке бесед imBox (Максим 26.11.2026),
// только администраторам, со ссылкой «Переустановить» (Максим 27.11.2026); менеджеры плашку не видят.
// ~~менеджеру — «Сообщите администратору amoCRM»~~ — устарело (было до 27.11.2026).
// Виджет при этом продолжает работать. amoCRM перерисовывает список — sync() из наблюдателя возвращает плашку на место.
(function (root, factory) {
    if (typeof define === 'function' && define.amd) define([], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory();
})(this, function () {
    'use strict';

    var LIST = '#inbox_messaging_list';

    return function createNotice(deps) {
        function build() {
            var box = document.createElement('div');
            box.className = 'rkrs-cav-notice';
            box.setAttribute('role', 'status');
            var text = document.createElement('span');
            text.textContent = 'Аватар в imBox: требуется переустановка виджета.';
            box.appendChild(text);
            var a = document.createElement('a');
            a.href = deps.reinstallUrl;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.textContent = 'Переустановить';
            box.appendChild(document.createTextNode(' '));
            box.appendChild(a);
            return box;
        }

        function sync(status) {
            var list = document.querySelector(LIST);
            var mine = document.querySelector('.rkrs-cav-notice');
            if (status !== 'error' || !list || !deps.isAdmin()) {
                if (mine) mine.parentNode.removeChild(mine);
                return;
            }
            if (mine && mine.parentNode === list && list.firstChild === mine) return;
            if (mine) mine.parentNode.removeChild(mine);
            list.insertBefore(build(), list.firstChild);
        }

        return { sync: sync };
    };
});
