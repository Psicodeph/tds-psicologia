// ============================================================================
//  Modo demostración
//
//  Para mostrar la plataforma sin exponer a nadie. No copia datos ni crea una
//  base aparte: toma los datos reales al cargarlos y les cambia el nombre en
//  memoria, antes de que lleguen a la pantalla. La base de datos no se toca.
//
//  Tres cosas que hace y que no son obvias:
//
//  1. Limpia también el texto libre. De poco sirve ocultar el nombre en la
//     ficha si la conclusión dice "Jonathan mejoró su concentración".
//  2. Limpia lo que se le manda a la IA. Si los nombres viajaran al modelo,
//     la respuesta los escribiría en pantalla delante del público.
//  3. Deja la app de solo lectura. Mientras está activo no se guarda nada:
//     ni un nombre falso en la base, ni una edición hecha sin querer durante
//     la presentación.
// ============================================================================

window.ModoDemo = (function(){
  const CLAVE = 'tds-demo';

  function activo(){
    try { return localStorage.getItem(CLAVE) === '1'; } catch(e) { return false; }
  }
  function prender(v){
    try { localStorage.setItem(CLAVE, v ? '1' : '0'); } catch(e) {}
    location.reload();
  }

  function sinAcentos(t){
    return (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  function escapar(t){
    return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  // "Fernández" y "Fernandez" son la misma persona, pero el texto alrededor
  // no se toca: si se comparara quitando acentos a todo, la interpretación
  // entera quedaría sin tildes y el informe se vería mal.
  const VARIANTES = { a:'aáàäâ', e:'eéèëê', i:'iíìïî', o:'oóòöô', u:'uúùüû', n:'nñ', c:'cç' };
  function patronFlexible(t){
    return escapar(sinAcentos(t)).split('').map(ch => {
      const v = VARIANTES[ch.toLowerCase()];
      return v ? '[' + v + v.toUpperCase() + ']' : ch;
    }).join('');
  }

  // ── Alias ───────────────────────────────────────────────────────────────
  // El número sale del orden de los id, no del orden en pantalla: así el
  // mismo atleta es "Atleta 7" en la ficha, en el informe y en la consulta.
  let MAPA = null;

  function construirMapa(atletas){
    const orden = atletas.map(a => a.id).sort();
    const nombres = {};
    orden.forEach((id, i) => { nombres[id] = 'Atleta ' + String(i + 1).padStart(2, '0'); });

    const centros = [...new Set(atletas.map(a => a.centro).filter(Boolean))].sort();
    const porCentro = {};
    centros.forEach((c, i) => { porCentro[c] = 'Centro ' + String.fromCharCode(65 + (i % 26)); });

    // Para limpiar el texto libre: el nombre entero primero, y después cada
    // palabra suelta de al menos cuatro letras. "Reyes" sola también delata.
    const reemplazos = [];
    atletas.forEach(a => {
      const alias = nombres[a.id];
      const entero = (a.nombre || '').trim();
      if (entero.length >= 3) reemplazos.push({ re: new RegExp(patronFlexible(entero), 'gi'), a: alias });
      sinAcentos(entero).split(/\s+/).forEach(t => {
        const limpio = t.replace(/[^A-Za-z]/g, '');
        if (limpio.length >= 4) reemplazos.push({ re: new RegExp('\\b' + patronFlexible(limpio) + '\\b', 'gi'), a: alias });
      });
    });
    // Los más largos primero, para no partir un nombre completo en pedazos.
    reemplazos.sort((x, y) => y.re.source.length - x.re.source.length);

    return { nombres, centros: porCentro, reemplazos };
  }

  function limpiarTexto(t){
    if (!t || typeof t !== 'string' || !MAPA) return t;
    let salida = t;
    MAPA.reemplazos.forEach(r => { salida = salida.replace(r.re, r.a); });
    return salida;
  }

  const CAMPOS_TEXTO = ['interpretacion', 'recomendaciones', 'conclusion',
                        'motivo_invalidez', 'notas', 'contexto', 'etiqueta',
                        'aplicada_por', 'interpretada_por', 'rival'];

  function limpiarFila(f){
    CAMPOS_TEXTO.forEach(k => { if (f[k]) f[k] = limpiarTexto(f[k]); });
    // Lo que vive dentro de `datos` también puede traer texto escrito a mano.
    if (f.datos && typeof f.datos === 'object') {
      Object.keys(f.datos).forEach(k => {
        if (typeof f.datos[k] === 'string') f.datos[k] = limpiarTexto(f.datos[k]);
      });
    }
    return f;
  }

  // Cambia los datos en memoria, en el lugar. Se llama apenas se cargan y
  // antes de pintar nada.
  function aplicar(cajas){
    if (!activo()) return;
    const atletas = cajas.atletas || [];
    if (!MAPA) MAPA = construirMapa(atletas);

    atletas.forEach(a => {
      a.nombre = MAPA.nombres[a.id] || 'Atleta';
      if (a.centro) a.centro = MAPA.centros[a.centro] || 'Centro';
      // La fecha exacta identifica; la edad hace falta para interpretar. Se
      // deja el año y se corre al 1 de julio, así la edad casi no se mueve.
      if (a.fecha_nacimiento) a.fecha_nacimiento = String(a.fecha_nacimiento).substring(0, 4) + '-07-01';
      if (a.notas) a.notas = limpiarTexto(a.notas);
    });

    ['evaluaciones', 'sesiones', 'competencias', 'aplicaciones'].forEach(k => {
      (cajas[k] || []).forEach(limpiarFila);
    });
    (cajas.competencias || []).forEach(c => { if (c.nombre) c.nombre = limpiarTexto(c.nombre); });
    (cajas.aplicaciones || []).forEach(x => { if (x.nombre) x.nombre = limpiarTexto(x.nombre); });
  }

  // ── Solo lectura ────────────────────────────────────────────────────────
  // Se corta en el cliente de Supabase y no botón por botón: así no queda
  // ninguna pantalla por fuera, ni ahora ni cuando se agregue otra.
  function talonDeError(){
    const r = { data: null, error: { message: 'Modo demostración: no se guarda nada.' } };
    const talon = new Proxy(function(){}, {
      get(_, k){
        if (k === 'then') return (ok, mal) => Promise.resolve(r).then(ok, mal);
        if (k === 'catch' || k === 'finally') return () => talon;
        return () => talon;
      },
      apply(){ return talon; }
    });
    return talon;
  }

  function blindar(sb){
    if (!activo() || !sb) return sb;
    const deOrigen = sb.from.bind(sb);
    sb.from = function(tabla){
      const q = deOrigen(tabla);
      ['insert', 'update', 'upsert', 'delete'].forEach(m => { q[m] = talonDeError; });
      return q;
    };
    if (sb.rpc) {
      const rpcOrigen = sb.rpc.bind(sb);
      // Las consultas de lectura siguen; lo que escribe, no.
      const ESCRIBEN = ['guardar_prueba', 'codigo_nuevo'];
      sb.rpc = function(nombre, args){
        return ESCRIBEN.includes(nombre) ? talonDeError() : rpcOrigen(nombre, args);
      };
    }
    return sb;
  }

  // ── La barra y el interruptor ───────────────────────────────────────────
  function barra(){
    if (!document.getElementById('demo-estilos')) {
      const e = document.createElement('style');
      e.id = 'demo-estilos';
      e.textContent =
        '#demo-barra{background:#854F0B;color:#fff;font-weight:800;font-size:13.5px;' +
        'text-align:center;padding:7px 16px;line-height:1.4}' +
        '#demo-barra button{background:rgba(255,255,255,.18);color:#fff;border:1px solid rgba(255,255,255,.5);' +
        'border-radius:7px;padding:3px 10px;font-family:inherit;font-size:12.5px;font-weight:800;' +
        'cursor:pointer;margin-left:10px}' +
        '.btn-demo{background:none;border:1px solid var(--borde);border-radius:8px;padding:6px 11px;' +
        'font-family:inherit;font-size:14px;font-weight:700;color:var(--ink2);cursor:pointer;white-space:nowrap}' +
        '@media print{#demo-barra{display:none}}';
      document.head.appendChild(e);
    }

    if (activo()) {
      const b = document.createElement('div');
      b.id = 'demo-barra';
      b.appendChild(document.createTextNode(
        'MODO DEMOSTRACIÓN · nombres y centros ocultos · no se guarda nada'));
      const x = document.createElement('button');
      x.textContent = 'Salir';
      x.addEventListener('click', () => prender(false));
      b.appendChild(x);
      document.body.insertBefore(b, document.body.firstChild);
    }

    // El interruptor va en el menú, al lado del de tema.
    const nav = document.querySelector('nav');
    if (nav) {
      const t = document.createElement('button');
      t.className = 'btn-demo';
      t.id = 'btn-demo';
      t.textContent = activo() ? '🎭 Demo activo' : '🎭 Demo';
      t.title = activo()
        ? 'Volver a ver los datos reales'
        : 'Oculta los nombres para mostrar la plataforma sin exponer a nadie';
      t.addEventListener('click', () => {
        if (activo()) prender(false);
        else if (confirm('Activar el modo demostración.\n\nLos nombres de los atletas se reemplazan por ' +
                         '"Atleta 01", "Atleta 02"… en toda la plataforma, incluidos los informes y lo que ' +
                         'se le manda a la IA.\n\nMientras esté activo no se guarda ningún cambio.'))
          prender(true);
      });
      nav.appendChild(t);
    }
  }

  return { activo, aplicar, blindar, barra, limpiarTexto, prender };
})();
