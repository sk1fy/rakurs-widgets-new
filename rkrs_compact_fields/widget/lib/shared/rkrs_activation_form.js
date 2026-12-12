define(['../activation-promo.js'], function (promo) {
  'use strict';

  var FALLBACK_COUNTRIES = [
    { name: "Россия", dialCode: "+7", mask: "(###) ###-##-##" },
    { name: "Казахстан", dialCode: "+7", mask: "(###) ###-##-##" },
    { name: "Беларусь", dialCode: "+375", mask: "(##) ###-##-##" },
    { name: "Узбекистан", dialCode: "+998", mask: "(##) ###-##-##" },
    { name: "Киргизия", dialCode: "+996", mask: "(###) ###-###" },
    { name: "Армения", dialCode: "+374", mask: "(##) ###-###" },
    { name: "Грузия", dialCode: "+995", mask: "(###) ###-###" },
    { name: "Азербайджан", dialCode: "+994", mask: "(##) ###-##-##" },
    { name: "Таджикистан", dialCode: "+992", mask: "(##) ###-##-##" },
    { name: "Украина", dialCode: "+380", mask: "(##) ###-##-##" },
  ];
  // Маски, где длина номера известна точно (как в прежней проверке minLengthByMask).
  var STRICT_MASKS = ["(###) ###-##-##", "(##) ###-##-##", "(###) ####", "(###) ###-###", "(##) ###-###"];

  function normCountry(c) {
    var mask = String(c.mask || "").trim() || "(###) ###-####";
    return {
      name: String(c.name || "").trim(),
      code: String(c.dialCode || "").replace(/\D/g, ""),
      mask: mask,
      len: mask.split("#").length - 1,
      strict: STRICT_MASKS.indexOf(mask) !== -1,
    };
  }

  function makePhone(list) {
    var countries = list.map(normCountry).filter(function (c) { return c.name && c.code; });
    var ru = countries.find(function (c) { return c.name === "Россия"; }) || countries[0];
    var kz = countries.find(function (c) { return c.name === "Казахстан"; }) || ru;

    function by7(nat) {
      return /^[67]/.test(nat) ? kz : ru;
    }
    function byCode(d) {
      var best = null;
      countries.forEach(function (c) {
        if (d.indexOf(c.code) === 0 && (!best || c.code.length > best.code.length)) best = c;
      });
      return best;
    }
    function pick(c, nat) {
      return c.code === "7" ? by7(nat) : c;
    }
    function status(country, nat) {
      var st;
      if (!nat.length) st = "empty";
      else if (nat.length > country.len) st = "long";
      else if (nat.length === country.len) st = "ok";
      else if (!country.strict && nat.length >= 6) st = "ok";
      else st = "short";
      return { country: country, nat: nat, st: st };
    }
    function parse(raw, cur) {
      var s = String(raw || "").trim();
      var intl = s.charAt(0) === "+";
      var d = s.replace(/\D/g, "");
      if (!intl && d.indexOf("00") === 0) {
        intl = true;
        d = d.slice(2);
      }
      var m, nat;
      if (intl) {
        m = byCode(d);
        if (m) return status(pick(m, d.slice(m.code.length)), d.slice(m.code.length));
        return status(cur, d);
      }
      if (cur.code === "7" && d.length === 11 && /^[78]/.test(d)) {
        nat = d.slice(1);
        return status(by7(nat), nat);
      }
      if (d.length > cur.len) {
        m = byCode(d);
        if (m) {
          nat = d.slice(m.code.length);
          var mm = pick(m, nat);
          if (nat.length === mm.len) return status(mm, nat);
        }
      }
      if (cur.code === "7" && d.length === 10) return status(by7(d), d);
      return status(cur, d);
    }
    function fmt(nat, mask) {
      var i = 0, out = "";
      for (var k = 0; k < mask.length; k++) {
        var ch = mask.charAt(k);
        if (ch === "#") {
          if (i >= nat.length) break;
          out += nat.charAt(i++);
        } else if (i < nat.length) out += ch;
      }
      if (i < nat.length) out += " " + nat.slice(i);
      return out;
    }
    return { countries: countries, ru: ru, parse: parse, fmt: fmt, status: status };
  }

  function formHtml() {
    return (
      '<div class="rkrs-af rkrs-af--single">' +
      '<div class="rkrs-af__main">' +
      '<h2 class="rkrs-af__title">Активация виджета</h2>' +
      '<label class="rkrs-af__field"><span>Имя</span><input type="text" autocomplete="given-name" class="rkrs-af__input" data-rkrs="name" maxlength="512" required></label>' +
      '<div class="rkrs-af__field"><span>Телефон</span>' +
      '<div class="rkrs-af__phone" data-rkrs="phone-box">' +
      '<span class="rkrs-af__cc"><span data-rkrs="cc-label">+7</span><select data-rkrs="cc" aria-label="Страна"></select></span>' +
      '<input type="tel" inputmode="tel" autocomplete="tel" name="rkrs_phone" aria-label="Телефон" data-rkrs="phone" placeholder="(000) 000-00-00" />' +
      "</div>" +
      '<span class="rkrs-af__hint" data-rkrs="hint" aria-live="polite">Укажите действующий номер, по которому мы сможем помочь с виджетом.</span>' +
      "</div>" +
      '<div class="rkrs-af__error" data-rkrs="error" role="status" hidden></div>' +
      '<button type="button" class="rkrs-af__btn" data-rkrs="submit"><span data-rkrs="submit-text">Активировать доступ</span>' +
      '<span data-rkrs="submit-wait" hidden>Подождите, идёт активация…</span></button>' +
      '<p class="rkrs-af__foot">Нажимая кнопку, вы разрешаете связаться с вами по указанному номеру по вопросам работы виджета.</p>' +
      "</div></div>"
    );
  }

  class ActivationForm {
    constructor(root, activate, onSuccess, saved) {
      this.q = (key) => root.querySelector('[data-rkrs="' + key + '"]');
      this.activate = activate;
      this.onSuccess = onSuccess;
      this.phone = makePhone(FALLBACK_COUNTRIES);
      this.cur = this.phone.ru;
      this.fillCountries();
      this.promo = promo.insertBefore(this.q("error"));

      const inp = this.q("phone");
      this.q("name").addEventListener("input", () => this.render(this.phone.parse(inp.value, this.cur), false));
      inp.addEventListener("input", () => this.render(this.phone.parse(inp.value, this.cur), inp.selectionStart === inp.value.length));
      inp.addEventListener("change", () => this.render(this.phone.parse(inp.value, this.cur), true));
      inp.addEventListener("blur", () => this.render(this.phone.parse(inp.value, this.cur), true));
      this.q("cc").addEventListener("change", (e) => {
        this.cur = this.phone.countries[parseInt(e.target.value, 10)] || this.cur;
        this.render(this.phone.status(this.cur, this.digits()), true);
      });
      this.q("submit").addEventListener("click", () => void this.submit());
      root.querySelector(".rkrs-af__main").addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing && event.target.matches("input")) {
          event.preventDefault();
          void this.submit();
        }
      });
      this.busy = false;
      this.q("name").value = saved.name || "";
      this.promo.value = saved.promo_code || "";
      this.render(this.phone.parse(saved.phone || "", this.cur), true);
      if (saved.error) this.showError(saved.error);
    }

    digits() {
      return this.q("phone").value.replace(/\D/g, "");
    }

    fillCountries() {
      const sel = this.q("cc");
      sel.innerHTML = "";
      this.phone.countries.forEach((c, i) => {
        const o = document.createElement("option");
        o.value = String(i);
        o.textContent = c.name + " +" + c.code;
        sel.appendChild(o);
      });
      sel.value = String(this.phone.countries.indexOf(this.cur));
    }

    render(r, reformat) {
      this.complete = r.st === "ok" && Boolean(this.q("name").value.trim());
      this.q("submit").disabled = this.busy || !this.complete;
      const p = this.phone;
      this.cur = r.country;
      this.q("cc").value = String(p.countries.indexOf(this.cur));
      this.q("cc-label").textContent = "+" + this.cur.code;
      const inp = this.q("phone");
      inp.placeholder = p.fmt("0".repeat(this.cur.len), this.cur.mask);
      if (reformat) inp.value = p.fmt(r.nat, this.cur.mask);
      const hint = this.q("hint");
      let text = "Укажите действующий номер, по которому мы сможем помочь с виджетом.";
      let cls = "";
      if (r.st === "ok") {
        text = "✓ Сохраним: +" + this.cur.code + " " + p.fmt(r.nat, this.cur.mask) + " · " + this.cur.name;
        cls = "ok";
      } else if (r.st === "short") {
        text = "Не хватает цифр: " + r.nat.length + " из " + this.cur.len;
        cls = "bad";
      } else if (r.st === "long") {
        text = "Лишние цифры: " + r.nat.length + " вместо " + this.cur.len + " — проверьте номер";
        cls = "bad";
      }
      hint.textContent = text;
      hint.className = "rkrs-af__hint" + (cls ? " rkrs-af__hint--" + cls : "");
      this.q("phone-box").classList.toggle("rkrs-af--bad", r.st === "long");
    }

    showError(message) {
      const el = this.q("error");
      el.textContent = message;
      el.hidden = false;
      this.setBusy(false);
    }

    setBusy(busy) {
      this.busy = busy;
      this.promo.disabled = busy;
      this.q("submit").disabled = busy || !this.complete;
      this.q("submit-text").hidden = busy;
      this.q("submit-wait").hidden = !busy;
    }

    async submit() {
      if (this.q("submit").disabled) return;
      const number = this.phone.parse(this.q("phone").value, this.cur);
      this.render(number, true);
      if (number.st !== "ok") {
        this.q("phone-box").classList.add("rkrs-af--bad");
        if (number.st === "empty") this.q("hint").textContent = "Укажите телефон";
        return;
      }
      if (!this.complete) return;
      this.q("error").hidden = true;
      this.setBusy(true);
      try {
        await this.activate({
          name: this.q("name").value.trim(),
          phone: "+" + number.country.code + number.nat,
          ...promo.fields(this.promo.value)
        });
      } catch (error) {
        this.showError(error?.message || "Не удалось активировать доступ. Попробуйте ещё раз или напишите нам.");
        if (error?.code === "invalid_promo_code") this.promo.focus();
        return;
      }
      this.onSuccess();
    }
  }

  var FORM_CSS =
    ".rkrs-af{--af-text:#363b44;--af-text-2:#6b6d72;--af-text-3:#92989b;--af-bg:#fff;--af-bg-2:#f5f5f5;--af-line:#e3e3e3;--af-line-2:#c5c5c5;" +
    "--af-blue:#4c8bf7;--af-blue-hover:#3f7de6;--af-blue-soft:#edf3fe;--af-link:#0057a9;--af-ok:#2e9e5b;--af-ok-soft:#eaf7ef;--af-bad:#e5484d;" +
    "font-family:'PT Sans','Helvetica Neue',Arial,sans-serif;color:var(--af-text);background:var(--af-bg);border:1px solid var(--af-line);border-radius:6px;overflow:hidden;" +
    "display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));max-width:820px;margin:20px auto;box-sizing:border-box;text-align:left}" +
    ".rkrs-af *{box-sizing:border-box}.rkrs-af [hidden]{display:none!important}" +
    ".rkrs-af--single{grid-template-columns:minmax(0,1fr);max-width:480px}" +
    ".rkrs-af__main{padding:28px 28px 24px;display:grid;gap:16px;align-content:start;margin:0}" +
    ".rkrs-af__title{margin:0;font-size:22px;font-weight:700;color:var(--af-text);line-height:1.25}" +
    ".rkrs-af__sub{margin:4px 0 0;color:var(--af-text-2);font-size:15px}" +
    ".rkrs-af__field{display:grid;gap:6px;margin:0;cursor:default}.rkrs-af__field>span{font-size:13px;color:var(--af-text-2)}" +
    ".rkrs-af__phone{display:flex;border:1px solid var(--af-line-2);border-radius:4px;background:var(--af-bg)}" +
    ".rkrs-af__phone:focus-within,.rkrs-af__input:focus{border-color:var(--af-blue);box-shadow:0 0 0 3px var(--af-blue-soft);outline:none}" +
    ".rkrs-af__cc{position:relative;display:flex;align-items:center;gap:6px;padding:0 10px 0 12px;border-right:1px solid var(--af-line);font-size:15px;white-space:nowrap;color:var(--af-text)}" +
    ".rkrs-af__cc:after{content:'';width:6px;height:6px;border-right:1.5px solid var(--af-text-3);border-bottom:1.5px solid var(--af-text-3);transform:rotate(45deg) translateY(-2px)}" +
    ".rkrs-af__cc select{position:absolute;inset:0;width:100%;opacity:0;cursor:pointer;font-size:15px}" +
    ".rkrs-af__phone input,.rkrs-af__input{font:16px 'PT Sans','Helvetica Neue',Arial,sans-serif;color:var(--af-text);padding:10px 12px;min-width:0;width:100%;height:auto;line-height:1.3;background:transparent;border:0;outline:none;box-shadow:none}" +
    ".rkrs-af__phone input{flex:1}" +
    ".rkrs-af__input{border:1px solid var(--af-line-2);border-radius:4px;background:var(--af-bg)}" +
    ".rkrs-af__phone input::placeholder,.rkrs-af__input::placeholder{color:var(--af-text-3)}" +
    ".rkrs-af .rkrs-af--bad{border-color:var(--af-bad)!important}" +
    ".rkrs-af__hint{font-size:13px;min-height:19px;color:var(--af-text-3)}.rkrs-af__hint--ok{color:var(--af-ok)}.rkrs-af__hint--bad{color:var(--af-bad)}" +
    ".rkrs-af__error{color:var(--af-bad);font-size:14px}" +
    ".rkrs-af__btn{font:700 15px 'PT Sans','Helvetica Neue',Arial,sans-serif;color:#fff;background:var(--af-blue);border:0;border-radius:4px;padding:12px 18px;cursor:pointer;width:100%;text-decoration:none;text-align:center}" +
    ".rkrs-af__btn:hover{background:var(--af-blue-hover)}.rkrs-af__btn:disabled{opacity:.7;cursor:default}" +
    ".rkrs-af__btn:focus-visible{outline:2px solid var(--af-blue);outline-offset:2px}" +
    ".rkrs-af__foot{margin:0;font-size:13px;color:var(--af-text-2);line-height:1.45}.rkrs-af__foot a,.rkrs-af__link-strong{color:var(--af-link)}" +
    "[data-color-scheme=dark] .rkrs-af{--af-text:#e5eaf3;--af-text-2:#aab3bd;--af-text-3:#7f8992;--af-bg:#1b2229;--af-bg-2:#222b33;--af-line:#2f3a44;--af-line-2:#44515c;--af-blue-soft:#1f3350;--af-link:#7fb0ff;--af-ok-soft:#173326}";

  function mount(host, activate, onSuccess, saved) {
    host.innerHTML = formHtml();
    const style = document.createElement("style");
    style.textContent = FORM_CSS;
    host.append(style);
    new ActivationForm(host, activate, onSuccess, saved || {});
  }

  return { mount };
});
