/*
 * chillka · lector del libro: convierte el texto compilado (#texto) en hojas que se pasan
 * con el efecto de página que se dobla, usando StPageFlip (page-flip, MIT), cargada
 * desde un CDN en index.html. Si la biblioteca no carga, el libro se lee como una
 * columna de texto normal (el HTML ya trae todo el texto).
 *
 * Marcado que espera (lo genera build.mjs desde content/libro.md):
 *   <article id="texto">
 *     <section class="portada">…</section>   portada, hoja propia
 *     <nav class="indice">…</nav>             índice, hoja propia; se le agregan los números de página
 *     <h2 class="capitulo" id="cap-N">        cada capítulo empieza en hoja nueva
 *     <h3 class="pieza">, <p class="nota">, <p class="marca">   no quedan solos al pie de una hoja
 *     <div class="estrofa"><span class="verso">…</span>…</div>  nunca se corta, salvo que no quepa en una hoja entera
 *     <p class="parrafo">                     prosa: se corta entre palabras si hace falta
 *     <hr class="salto">                      salto de hoja forzado
 *   </article>
 *
 * Modos (se eligen solos y se recalculan al cambiar el tamaño de la ventana):
 *   doble   pantalla ancha y apaisada: libro abierto, dos hojas.
 *   simple  celular o pantalla angosta: una hoja a la vez.
 * En ambos la hoja se arrastra con el mouse o el dedo, o se pasa con teclas y clics.
 *
 * Teclas: → Espacio AvPág siguiente · ← Mayús+Espacio RePág anterior · Inicio / Fin ·
 *         I índice · F pantalla completa · H o ? ayuda · Esc cierra la ayuda.
 * Ratón: clic en la hoja derecha avanza, en la izquierda retrocede; también se arrastra.
 * Celular: sin animación de hoja; se toca el lado derecho (avanza) o izquierdo (retrocede), o se usan las flechas de la barra.
 *
 * Dirección: #pag=N abre la página N; #cap-N abre el capítulo N.
 * Impresión: Cmd+P (Ctrl+P) o el botón Imprimir usan el texto continuo con
 * book.css @media print (A5). ?imprimir muestra en pantalla el texto continuo.
 */
(function () {
  'use strict';

  const raiz = document.documentElement;
  const texto = document.getElementById('texto');
  if (!texto) return;

  const parametros = new URLSearchParams(location.search);
  if (parametros.has('imprimir') || parametros.has('print')) {
    raiz.classList.remove('visor');
    raiz.classList.add('vista-impresion');
    return;
  }
  if (!window.St || !window.St.PageFlip) {
    raiz.classList.remove('visor'); // sin la biblioteca: lectura en columna
    return;
  }
  raiz.classList.add('visor');

  const TIEMPO_GIRO = 600;               // duración del giro de la hoja, en milisegundos (900 = velocidad original; menor = más rápido)
  const PROPORCION = 0.68;               // ancho / alto de la hoja
  const ARRASTRE = '.capitulo, .pieza, .nota, .marca'; // no quedan al pie de una hoja
  const PALABRAS_MIN = 6;                // mínimo de palabras para cortar un párrafo
  const tituloLibro = document.title;
  const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)');

  // Preferencias del lector (se guardan en el navegador).
  const ESCALAS = [0.85, 1, 1.15, 1.3, 1.5];
  const guardado = (k, d) => { try { const v = localStorage.getItem('chillka.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const guardar = (k, v) => { try { localStorage.setItem('chillka.' + k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };
  let escala = ESCALAS.includes(guardado('escala', 1)) ? guardado('escala', 1) : 1; // 1 = tamaño original
  let juntos = guardado('juntos', false) === true;                                    // estrofas sin partir entre hojas (por defecto, pueden partirse)

  const fuentes = Array.from(texto.children);
  fuentes.forEach((b, i) => { b.dataset.src = i; });

  // ---------------------------------------------------------------- DOM

  const visor = document.createElement('div');
  visor.id = 'visor';
  visor.setAttribute('aria-hidden', 'true'); // el texto completo sigue en #texto, legible por buscadores y lectores de pantalla
  visor.innerHTML =
    '<div id="escena"></div>' +
    '<nav id="barra" aria-label="Navegación del libro">' +
    '<button type="button" data-accion="anterior" aria-label="Página anterior" title="Página anterior (←)">‹</button>' +
    '<span id="indicador" aria-live="polite"></span>' +
    '<button type="button" data-accion="siguiente" aria-label="Página siguiente" title="Página siguiente (→)">›</button>' +
    '<span class="sep"></span>' +
    '<button type="button" data-accion="indice" title="Índice (I)">Índice</button>' +
        '<button type="button" data-accion="ajustes" class="aa" title="Tamaño de letra y estrofas" aria-haspopup="true"><span class="aa-g">A</span><span class="aa-p">a</span></button>' +
    '<button type="button" data-accion="ayuda" class="ayuda-b" aria-label="Ayuda" title="Ayuda (H)">?</button>' +
    '</nav>';
  const ayuda = document.createElement('div');
  ayuda.id = 'ayuda';
  ayuda.hidden = true;
  ayuda.innerHTML =
    '<div class="caja" role="dialog" aria-label="Cómo leer este libro"><h2>Cómo leer</h2><dl>' +
    '<dt><kbd>→</kbd> <kbd>Espacio</kbd></dt><dd>Página siguiente</dd>' +
    '<dt><kbd>←</kbd></dt><dd>Página anterior</dd>' +
    '<dt><kbd>Inicio</kbd> <kbd>Fin</kbd></dt><dd>Portada · última página</dd>' +
    '<dt><kbd>I</kbd></dt><dd>Índice</dd>' +
    '<dt><kbd>F</kbd></dt><dd>Pantalla completa</dd>' +
    '<dt>Clic</dt><dd>En la hoja derecha pasa la página; en la izquierda retrocede</dd>' +
    '<dt>Celular</dt><dd>Toca el lado derecho para avanzar y el izquierdo para retroceder, o usa las flechas de abajo</dd>' +
    '<dt>aA</dt><dd>Tamaño de letra y opción de mantener las estrofas juntas</dd>' +
    '<dt>Papel</dt><dd><kbd>Cmd</kbd>+<kbd>P</kbd>: hojas A5, un capítulo por página</dd>' +
    '</dl><p>Toca en cualquier parte para cerrar</p></div>';
  const ajustes = document.createElement('div');
  ajustes.id = 'ajustes';
  ajustes.hidden = true;
  ajustes.innerHTML =
    '<div class="fila"><span>Letra</span>' +
    '<button type="button" data-ajuste="menos" aria-label="Letra más pequeña">A−</button>' +
    '<output id="escala-valor" aria-live="polite"></output>' +
    '<button type="button" data-ajuste="mas" aria-label="Letra más grande">A+</button></div>' +
    '<label class="fila"><input type="checkbox" id="opcion-juntos"> <span>Mantener las estrofas juntas</span></label>';
  const aviso = document.createElement('div');
  aviso.id = 'aviso';
  const medidor = document.createElement('div');
  medidor.id = 'medidor';
  medidor.setAttribute('aria-hidden', 'true');
  const sonda = document.createElement('div');
  sonda.id = 'sonda';
  document.body.append(visor, ajustes, ayuda, aviso, medidor, sonda);

  const escena = visor.querySelector('#escena');
  const indicador = visor.querySelector('#indicador');
  const botonAnt = visor.querySelector('[data-accion="anterior"]');
  const botonSig = visor.querySelector('[data-accion="siguiente"]');

  // ---------------------------------------------------------------- estado

  let paginas = [];      // elementos .pagina
  let capituloEn = {};   // id de capítulo → índice de página
  let medida = null;     // { doble, w, h, fuente }
  let pos = 0;           // primera página visible
  let libro = null;      // instancia de St.PageFlip
  let contenedor = null; // elemento que contiene el libro
  let ultimaReal = 0;    // última página con texto (puede haber una en blanco después)

  // ---------------------------------------------------------------- medidas

  function medir() {
    const W = document.documentElement.clientWidth;
    const H = sonda.offsetHeight || window.innerHeight;
    const barra = 48;
    const doble = W >= 860 && W / H >= 1.2;
    let w, h;
    if (doble) {
      h = Math.min(H - barra - 36, (W - 72) / 2 / PROPORCION, 980);
      w = h * PROPORCION;
    } else if (W <= 600) {
      w = W;
      h = H - barra;
    } else {
      h = Math.min(H - barra - 32, (W - 48) / PROPORCION, 980);
      w = h * PROPORCION;
    }
    w = Math.floor(w);
    h = Math.floor(h);
    const fuente = escala * (doble ? w * 0.043 : Math.max(15, Math.min(21, w * 0.047)));
    return { doble, w, h, juntos, fuente: Math.round(fuente * 10) / 10 };
  }

  function aplicarMedida(m) {
    raiz.style.setProperty('--pag-w', m.w + 'px');
    raiz.style.setProperty('--pag-h', m.h + 'px');
    raiz.style.setProperty('--fuente', m.fuente + 'px');
    visor.classList.toggle('doble', m.doble);
    visor.classList.toggle('simple', !m.doble);
    medidor.classList.toggle('simple', !m.doble);
  }

  // ---------------------------------------------------------------- paginación

  function nuevaPagina(clase) {
    const p = document.createElement('div');
    p.className = 'pagina' + (clase ? ' ' + clase : '');
    p.innerHTML = '<header class="cabeza"></header><div class="cuerpo"></div><footer class="folio"></footer>';
    return p;
  }

  function clonar(fuente) {
    const c = fuente.cloneNode(true);
    if (c.id) c.dataset.ancla = c.id;
    c.removeAttribute('id');
    c.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
    return c;
  }

  function paginar() {
    paginas = [];
    capituloEn = {};
    medidor.textContent = '';
    let pag = null;
    let capitulo = '';

    const cuerpo = () => pag.querySelector('.cuerpo');
    const abrir = (clase) => {
      pag = nuevaPagina(clase);
      pag.dataset.capitulo = capitulo;
      medidor.appendChild(pag);
    };
    const cerrar = () => {
      if (pag && cuerpo().children.length) paginas.push(pag);
      if (pag) pag.remove();
      pag = null;
    };
    const cabe = () => {
      const c = cuerpo();
      const u = c.lastElementChild;
      return !u || u.getBoundingClientRect().bottom <= c.getBoundingClientRect().bottom + 0.5;
    };
    const vacia = () => cuerpo().children.length === 0;

    // Corta un párrafo en la última palabra que cabe; devuelve [parte, resto] o null.
    function cortarParrafo(n) {
      const cortes = [];
      const recorrido = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
      let t;
      while ((t = recorrido.nextNode())) {
        for (let i = 0; i < t.data.length; i++) if (t.data[i] === ' ') cortes.push({ nodo: t, i });
      }
      const partir = (k) => {
        const r1 = document.createRange();
        r1.setStart(n, 0);
        r1.setEnd(cortes[k].nodo, cortes[k].i);
        const r2 = document.createRange();
        r2.setStart(cortes[k].nodo, cortes[k].i + 1);
        r2.setEnd(n, n.childNodes.length);
        const a = n.cloneNode(false);
        a.appendChild(r1.cloneContents());
        a.classList.add('cortado');
        const b = n.cloneNode(false);
        b.appendChild(r2.cloneContents());
        b.classList.remove('primero');
        b.classList.add('continua');
        delete b.dataset.ancla;
        return [a, b];
      };
      let lo = PALABRAS_MIN - 1, hi = cortes.length - 1, mejor = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const [a] = partir(mid);
        cuerpo().appendChild(a);
        const ok = cabe();
        a.remove();
        if (ok) { mejor = mid; lo = mid + 1; } else hi = mid - 1;
      }
      return mejor < 0 ? null : partir(mejor);
    }

    // Corta una estrofa por versos (solo si no cabe ni en una hoja entera).
    function cortarEstrofa(n, minimo = 1) {
      const versos = Array.from(n.children);
      for (let k = versos.length - minimo; k >= minimo; k--) {
        const a = n.cloneNode(false);
        versos.slice(0, k).forEach((v) => a.appendChild(v.cloneNode(true)));
        cuerpo().appendChild(a);
        const ok = cabe();
        a.remove();
        if (ok) {
          const b = n.cloneNode(false);
          versos.slice(k).forEach((v) => b.appendChild(v.cloneNode(true)));
          b.classList.add('continua');
          delete b.dataset.ancla;
          return [a, b];
        }
      }
      return null;
    }

    function colocar(bloque) {
      const cola = [bloque];
      let intentos = 0;
      while (cola.length && intentos++ < 500) {
        const n = cola.shift();
        cuerpo().appendChild(n);
        if (cabe()) continue;
        n.remove();

        // Títulos y notas al final de la hoja: se van con el bloque que sigue.
        const hijos = Array.from(cuerpo().children);
        let desde = hijos.length;
        while (desde > 0 && hijos[desde - 1].matches(ARRASTRE)) desde--;
        const soloTitulos = desde === 0 && hijos.length > 0;

        if (n.matches('.parrafo')) {
          const partes = cortarParrafo(n);
          if (partes) {
            cuerpo().appendChild(partes[0]);
            cerrar(); abrir();
            cola.unshift(partes[1]);
            continue;
          }
        }
        // Estrofas opcionalmente partibles: se corta por versos (mínimo 2 en cada hoja).
        if (!medida.juntos && n.matches('.estrofa') && !vacia() && !soloTitulos) {
          const partes = cortarEstrofa(n, 2);
          if (partes) {
            cuerpo().appendChild(partes[0]);
            cerrar(); abrir();
            cola.unshift(partes[1]);
            continue;
          }
        }
        if (!vacia() && !soloTitulos) {
          const arrastre = hijos.slice(desde);
          arrastre.forEach((e) => e.remove());
          cerrar(); abrir();
          arrastre.forEach((e) => cuerpo().appendChild(e));
          cola.unshift(n);
          continue;
        }
        // Hoja vacía (o solo con títulos): el bloque no cabe entero en ninguna hoja.
        const partes = n.matches('.estrofa') ? cortarEstrofa(n) : null;
        if (partes) {
          cuerpo().appendChild(partes[0]);
          cerrar(); abrir();
          cola.unshift(partes[1]);
        } else {
          cuerpo().appendChild(n); // se acepta que desborde
          cerrar(); abrir();
        }
      }
    }

    for (const fuente of fuentes) {
      if (fuente.matches('.portada')) {
        cerrar(); abrir('pagina-portada'); cuerpo().appendChild(clonar(fuente)); cerrar();
        continue;
      }
      if (fuente.matches('.indice')) {
        // El índice puede ocupar varias hojas: las entradas se reparten entre ellas.
        cerrar();
        const titulo = fuente.querySelector('.indice-titulo');
        let ol = null;
        const nuevaHojaIndice = (conTitulo) => {
          abrir('pagina-indice');
          const nav = fuente.cloneNode(false);
          nav.removeAttribute('id');
          if (conTitulo && titulo) nav.appendChild(titulo.cloneNode(true));
          ol = document.createElement('ol');
          nav.appendChild(ol);
          cuerpo().appendChild(nav);
        };
        nuevaHojaIndice(true);
        for (const li of fuente.querySelectorAll('li')) {
          const copia = li.cloneNode(true);
          const num = copia.querySelector('.ind-pagina');
          if (num) num.textContent = '000'; // se mide con un número de relleno; los reales se escriben después
          ol.appendChild(copia);
          if (!cabe() && ol.children.length > 1) {
            copia.remove();
            cerrar();
            nuevaHojaIndice(false);
            ol.appendChild(copia);
          }
        }
        cerrar();
        continue;
      }
      if (fuente.matches('hr.salto')) { cerrar(); continue; }
      if (fuente.matches('.capitulo')) {
        cerrar();
        capitulo = (fuente.querySelector('.cap-nombre') || fuente).textContent.trim();
        abrir('inicio-capitulo');
      }
      if (!pag) abrir();
      colocar(clonar(fuente));
    }
    cerrar();

    // Folios, cabezas, lados y números del índice.
    paginas.forEach((p, i) => {
      const especial = p.matches('.pagina-portada, .pagina-indice');
      p.classList.add(i % 2 ? 'impar' : 'par');
      p.dataset.n = i;
      p.querySelector('.folio').textContent = especial ? '' : String(i);
      let cabeza = '';
      if (!especial && !p.matches('.inicio-capitulo')) {
        cabeza = medida.doble && i % 2 ? tituloLibro : p.dataset.capitulo;
      }
      p.querySelector('.cabeza').textContent = cabeza;
      p.querySelectorAll('.capitulo[data-ancla], .portada[data-ancla], .descargas[data-ancla]').forEach((c) => { capituloEn[c.dataset.ancla] = i; });
    });
    paginas.forEach((p) => {
      p.querySelectorAll('.indice a[data-ir]').forEach((a) => {
        const n = capituloEn[a.dataset.ir];
        a.querySelector('.ind-pagina').textContent = n === undefined ? '' : (n === 0 ? '—' : String(n)); // la portada no lleva folio
      });
    });
  }

  // ---------------------------------------------------------------- vista

  const ultima = () => ultimaReal;

  // Primera página del pliego que contiene la página i (la portada va sola).
  function normalizar(i) {
    i = Math.max(0, Math.min(ultima(), i));
    if (!medida.doble) return i;
    return i === 0 ? 0 : (i % 2 ? i : i - 1);
  }

  const siguienteDe = (p) => (medida.doble ? (p === 0 ? 1 : p + 2) : p + 1);

  function actualizarBarra() {
    let txt;
    if (pos === 0) txt = 'Portada';
    else if (medida.doble && pos + 1 <= ultima()) txt = `${pos}–${pos + 1} de ${ultima()}`;
    else txt = `${pos} de ${ultima()}`;
    indicador.textContent = txt;
    botonAnt.disabled = pos === 0;
    botonSig.disabled = siguienteDe(pos) > ultima();
    const hash = pos === 0 ? '' : '#pag=' + pos;
    if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash);
  }

  // Monta las hojas en la biblioteca. Cada hoja va dentro de un contenedor .page
  // (el que maneja la biblioteca) para que sus estilos no choquen con los míos.
  function montar(inicio) {
    if (libro) { try { libro.destroy(); } catch (e) { /* ya estaba suelto */ } libro = null; }
    escena.textContent = '';
    contenedor = document.createElement('div');
    contenedor.id = 'libro';
    escena.appendChild(contenedor);

    const elementos = paginas.map((p, i) => {
      const e = document.createElement('div');
      e.className = 'page';
      if (i === 0) e.dataset.density = 'hard'; // la tapa se dobla rígida
      e.appendChild(p);
      return e;
    });
    ultimaReal = paginas.length - 1;
    // Con tapa, el último pliego debe quedar completo: se agrega una hoja en blanco si hace falta.
    if (medida.doble && paginas.length % 2 === 0) {
      const b = document.createElement('div');
      b.className = 'page';
      b.appendChild(nuevaPagina('blanca'));
      elementos.push(b);
    }
    elementos.forEach((e) => contenedor.appendChild(e));

    libro = new window.St.PageFlip(contenedor, {
      width: medida.w,
      height: medida.h,
      size: 'fixed',
      showCover: true,
      usePortrait: true,
      startPage: inicio,
      drawShadow: true,
      maxShadowOpacity: 0.45,
      flippingTime: TIEMPO_GIRO,
      mobileScrollSupport: false,
      useMouseEvents: medida.doble, // en celular no se arrastra la hoja: solo se toca o se usan las flechas
      swipeDistance: 25,
      showPageCorners: medida.doble,
      disableFlipByClick: true, // el clic lo maneja clicEnHoja (derecha avanza, izquierda retrocede)
      clickEventForward: true,
    });
    libro.loadFromHTML(elementos);
    libro.on('flip', (e) => { pos = normalizar(e.data); actualizarBarra(); });
    libro.on('changeOrientation', () => actualizarBarra());
  }

  function irA(p) {
    p = normalizar(p);
    if (!libro) return;
    if (medida.doble) libro.flip(p); else libro.turnToPage(p); // en celular el cambio es directo
    pos = p;
    actualizarBarra();
  }
  const anteriorDe = (p) => (medida.doble ? (p <= 1 ? 0 : p - 2) : p - 1);
  // Con clic (o los botones de la barra) la hoja se anima; con el teclado el cambio es directo.
  function pasar(destino, animar, sentido) {
    if (animar && medida.doble) { sentido > 0 ? libro.flipNext('bottom') : libro.flipPrev('bottom'); return; }
    libro.turnToPage(destino);
    pos = normalizar(destino);
    actualizarBarra();
  }
  const siguiente = (animar = true) => { const p = siguienteDe(pos); if (p <= ultima()) pasar(p, animar, 1); };
  const anterior = (animar = true) => { if (pos > 0) pasar(anteriorDe(pos), animar, -1); };
  const paginaIndice = () => Math.max(0, paginas.findIndex((p) => p.matches('.pagina-indice')));

  function pantallaCompleta() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  function alternarAyuda(mostrarla) {
    ayuda.hidden = mostrarla === undefined ? !ayuda.hidden : !mostrarla;
  }

  function alternarAjustes(mostrarlo) {
    ajustes.hidden = mostrarlo === undefined ? !ajustes.hidden : !mostrarlo;
    visor.querySelector('[data-accion="ajustes"]').classList.toggle('activo', !ajustes.hidden);
  }
  function refrescarAjustes() {
    ajustes.querySelector('#escala-valor').textContent = Math.round(escala * 100) + ' %';
    ajustes.querySelector('#opcion-juntos').checked = juntos;
    ajustes.querySelector('[data-ajuste="menos"]').disabled = escala <= ESCALAS[0];
    ajustes.querySelector('[data-ajuste="mas"]').disabled = escala >= ESCALAS[ESCALAS.length - 1];
  }
  function aplicarAjustes() {
    guardar('escala', escala);
    guardar('juntos', juntos);
    refrescarAjustes();
    maquetar(true);
  }
  ajustes.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ajuste]');
    if (!b) return;
    const i = ESCALAS.indexOf(escala) + (b.dataset.ajuste === 'mas' ? 1 : -1);
    escala = ESCALAS[Math.max(0, Math.min(ESCALAS.length - 1, i))];
    aplicarAjustes();
  });
  ajustes.querySelector('#opcion-juntos').addEventListener('change', (e) => { juntos = e.target.checked; aplicarAjustes(); });
  document.addEventListener('pointerdown', (e) => {
    if (!ajustes.hidden && !e.target.closest('#ajustes, [data-accion="ajustes"]')) alternarAjustes(false);
  });
  refrescarAjustes();

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!ajustes.hidden) {
      if (e.key === 'Escape') { alternarAjustes(false); e.preventDefault(); }
      if (e.target.closest && e.target.closest('#ajustes')) return;
    }
    if (!ayuda.hidden && e.key !== 'h' && e.key !== 'H' && e.key !== '?') {
      if (e.key === 'Escape') alternarAyuda(false);
      return;
    }
    switch (e.key) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': siguiente(false); break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': anterior(false); break;
      case ' ': e.shiftKey ? anterior(false) : siguiente(false); break;
      case 'Home': irA(0); break;
      case 'End': irA(ultima()); break;
      case 'i': case 'I': irA(paginaIndice()); break;
      case 'f': case 'F': pantallaCompleta(); break;
      case 'h': case 'H': case '?': alternarAyuda(); break;
      default: return;
    }
    e.preventDefault();
  });

  visor.querySelector('#barra').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const accion = b.dataset.accion;
    if (accion === 'anterior') anterior(true);
    else if (accion === 'siguiente') siguiente(true);
    else if (accion === 'indice') irA(paginaIndice());
    else if (accion === 'ajustes') alternarAjustes();
    else if (accion === 'ayuda') alternarAyuda();
    if (accion !== 'ajustes') b.blur();
  });

  ayuda.addEventListener('click', () => alternarAyuda(false));

  // La biblioteca pasa la hoja con cualquier clic; los enlaces del índice no deben llegarle.
  ['mousedown', 'mouseup', 'touchstart', 'touchend'].forEach((tipo) => {
    escena.addEventListener(tipo, (e) => {
      if (e.target.closest && e.target.closest('a[data-ir]')) e.stopPropagation();
    }, true);
  });
  // Un clic: lado derecho pasa la hoja, lado izquierdo la devuelve (con la animación de la biblioteca).
  // Un arrastre (para doblar la hoja a mano) no cuenta como clic.
  let apoyo = null;
  escena.addEventListener('pointerdown', (e) => { apoyo = { x: e.clientX, y: e.clientY }; });
  function clicEnHoja(e) {
    if (e.target.closest('a')) return;
    if (apoyo && Math.hypot(e.clientX - apoyo.x, e.clientY - apoyo.y) > 8) return;
    if (String(window.getSelection())) return;
    const caja = contenedor.getBoundingClientRect();
    const izquierda = e.clientX < caja.left + caja.width / 2;
    if (izquierda) anterior(); else siguiente();
  }
  escena.addEventListener('click', (e) => {
    const enlace = e.target.closest('a[data-ir]');
    if (!enlace) { clicEnHoja(e); return; }
    e.preventDefault();
    const n = capituloEn[enlace.dataset.ir];
    if (n !== undefined) irA(n);
  });

  // ---------------------------------------------------------------- inicio y cambios de tamaño

  function anclaActual() {
    const pg = paginas[pos];
    const primero = pg && pg.querySelector('.cuerpo > *');
    return primero ? Number(primero.dataset.src) : 0;
  }

  function paginaDeAncla(src) {
    let mejor = 0;
    paginas.forEach((p, i) => {
      const primero = p.querySelector('.cuerpo > *');
      if (primero && Number(primero.dataset.src) <= src) mejor = i;
    });
    return mejor;
  }

  function maquetar(conservar) {
    const nueva = medir();
    if (medida && nueva.doble === medida.doble && nueva.w === medida.w && nueva.h === medida.h && nueva.fuente === medida.fuente && nueva.juntos === medida.juntos) return;
    const ancla = conservar ? anclaActual() : null;
    medida = nueva;
    aplicarMedida(medida);
    paginar();
    ultimaReal = paginas.length - 1;
    const inicio = normalizar(ancla === null ? posicionInicial() : paginaDeAncla(ancla));
    pos = inicio;
    montar(inicio);
    actualizarBarra();
  }

  function posicionInicial() {
    const h = decodeURIComponent(location.hash.slice(1));
    const m = h.match(/^pag=(\d+)$/);
    if (m) return Number(m[1]);
    if (h && capituloEn[h] !== undefined) return capituloEn[h];
    return 0;
  }

  let espera = null;
  window.addEventListener('resize', () => {
    clearTimeout(espera);
    espera = setTimeout(() => maquetar(true), 180);
  });
  window.addEventListener('hashchange', () => {
    const p = posicionInicial();
    if (normalizar(p) !== pos) irA(p);
  });

  function avisar(mensaje) {
    aviso.textContent = mensaje;
    aviso.classList.add('visible');
    setTimeout(() => aviso.classList.remove('visible'), 4000);
  }

  let iniciado = false;
  function iniciar() {
    if (iniciado) return;
    iniciado = true;
    maquetar(false);
    avisar(medida.doble ? 'Haz clic en la hoja derecha o izquierda, o usa ← →' : 'Toca el lado derecho o izquierdo de la hoja, o usa las flechas');
    // Si una fuente llega tarde, las medidas del texto cambian: se vuelve a paginar.
    if (document.fonts) document.fonts.addEventListener('loadingdone', () => { medida = null; maquetar(true); });
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(iniciar);
    setTimeout(iniciar, 2500);
  } else {
    iniciar();
  }
})();
