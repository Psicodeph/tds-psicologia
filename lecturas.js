// ============================================================================
//  Lecturas
//
//  Qué mide cada prueba y cómo se lee un resultado. Vive en un solo archivo
//  porque lo usan tres lugares distintos: la ficha del atleta, el informe y
//  el contexto que lee la IA. Si mañana cambia un criterio clínico, se cambia
//  acá y cambia en los tres.
//
//  Dos reglas de las que no se sale:
//
//  1. Esto NO concluye. Produce una lectura sugerida, marcada como tal, que
//     la psicóloga usa de borrador y reescribe. Mientras no la edite y la
//     guarde, el perfil sigue contando como incompleto.
//
//  2. Donde no hay baremos, no se inventa un nivel. Se dice la dirección y se
//     dice explícitamente contra qué NO se puede comparar.
// ============================================================================

window.Lecturas = (function(){

  function redondear(v, d){
    const f = Math.pow(10, d || 0);
    return Math.round(v * f) / f;
  }
  function seg(ms){
    if (ms == null) return null;
    return redondear(ms / 1000, 1);
  }
  function conSigno(v){
    return (v > 0 ? '+' : '') + v;
  }

  // ── Stroop de Golden ───────────────────────────────────────────────────
  const STROOP = {
    tipo: 'stroop',
    nombre: 'Stroop de Golden',
    mide: 'Control inhibitorio y resistencia a la interferencia. Las dos primeras ' +
          'láminas miden velocidad de lectura y de denominación; la tercera exige ' +
          'frenar la respuesta automática de leer para nombrar el color de la tinta.',
    comoSeLee: 'El puntaje de cada lámina son los aciertos: los ítems alcanzados menos ' +
               'los errores, en 45 segundos. La interferencia compara la tercera lámina ' +
               'contra lo que se esperaría de las dos primeras, así que descuenta la ' +
               'velocidad base del atleta: un atleta lento y uno rápido pueden tener la ' +
               'misma interferencia.',
    limites: 'Los baremos de Golden existen para la aplicación oral en papel y para la ' +
             'ventana de 45 segundos. Una toma hecha de otra forma no se compara con ellos.',

    leer: function(ev, previas){
      const d = (ev && ev.datos) || {};
      const ac = d.aciertos || {};
      const i = d.interferencia;
      const notas = [];

      if (i == null) return null;

      if (i >= 0) notas.push('La interferencia es ' + i + ': rindió en la tercera lámina lo ' +
        'que se esperaba de él o algo mejor. El control inhibitorio no aparece como un problema.');
      else if (i >= -5) notas.push('La interferencia es ' + i + ': está dentro de lo esperable. ' +
        'Un valor algo negativo es común y no distingue por sí solo.');
      else notas.push('La interferencia es ' + i + ': rindió bastante por debajo de lo que se ' +
        'esperaba de sus dos primeras láminas. Conviene mirar si le cuesta frenar la respuesta ' +
        'automática, y cruzarlo con lo que se ve en campo.');

      // La velocidad base importa aparte de la interferencia.
      if (ac.P != null && ac.C != null) {
        if (ac.P < 60) notas.push('La lámina de palabras dio ' + ac.P + ' aciertos, un valor bajo. ' +
          'Antes de leerlo como atención, conviene descartar dificultad lectora: si lee lento, ' +
          'todo lo demás baja con él.');
        else if (ac.C > ac.P) notas.push('Nombró colores más rápido de lo que leyó palabras, que es ' +
          'lo inverso de lo habitual. Vale revisar si entendió bien la consigna de la primera lámina.');
      }

      if (previas && previas.length) {
        const antes = previas[previas.length - 1];
        const ia = antes && antes.datos && antes.datos.interferencia;
        if (ia != null) {
          const delta = redondear(i - ia, 2);
          if (Math.abs(delta) < 2) notas.push('Respecto de la toma anterior la interferencia casi ' +
            'no se movió (' + conSigno(delta) + ').');
          else notas.push('Respecto de la toma anterior la interferencia cambió ' + conSigno(delta) +
            '. Con pocas tomas, un cambio de esta magnitud todavía puede ser variación normal.');
        }
      }

      return notas;
    }
  };

  // ── Cronómetro a ciegas ────────────────────────────────────────────────
  const CRONOMETRO = {
    tipo: 'cronometro',
    nombre: 'Cálculo de tiempo',
    mide: 'Percepción del intervalo, atención sostenida y nivel de activación. Si el ' +
          'atleta cuenta, además entra la memoria de trabajo: sostener la cuenta mientras ' +
          'espera y responder en el momento justo.',
    comoSeLee: 'Se le pide dejar pasar una cantidad de segundos y cortar. El error es lo ' +
               'que produjo menos lo que se le pidió, con signo: negativo es cortar antes. ' +
               'Importan dos cosas por separado: el sesgo (¿se adelanta o se atrasa siempre?) ' +
               'y la dispersión (¿es parejo?). La dispersión suele decir más que el promedio, ' +
               'pero solo es interpretable cuando el mismo intervalo se repitió varias veces: ' +
               'entre duraciones distintas el error crece solo, y la dispersión queda inflada.',
    limites: 'No tiene baremos publicados. Sirve para comparar al atleta consigo mismo y, con ' +
             'suficientes tomas, dentro del propio grupo. No se puede decir que está por ' +
             'encima o por debajo de lo esperable para su edad.',

    leer: function(ev, previas){
      const d = (ev && ev.datos) || {};
      const n = d.ensayos_validos || 0;
      if (!n) return null;
      const notas = [];
      const medio = d.error_medio_ms, desvio = d.desvio_ms;

      // El sesgo: hacia dónde se va, y si es consistente.
      if (medio != null) {
        const s = seg(medio);
        if (Math.abs(medio) < 1500) notas.push('El error medio es de ' + conSigno(s) + ' s: ' +
          'calcula el tiempo con bastante ajuste.');
        else if (medio < 0) notas.push('Corta antes de tiempo, en promedio ' + seg(-medio) + ' s. ' +
          'Un reloj interno acelerado suele ir con activación alta, ansiedad o impulsividad. ' +
          'Vale cruzarlo con la ansiedad estado y con lo que se ve antes de competir.');
        else notas.push('Corta tarde, en promedio ' + s + ' s de más. Suele pasar cuando la ' +
          'atención se va de la tarea, o con activación baja. Vale cruzarlo con concentración ' +
          'en el Loehr.');
      }

      // La dispersión, que muchas veces es el dato. Solo se lee cuando hay
      // repeticiones del mismo intervalo: si no, está inflada por la
      // diferencia de duración y diría cualquier cosa.
      const repetidos = (d.por_objetivo || []).filter(o => o.n > 1 && o.desvio_ms != null);
      if (repetidos.length) {
        repetidos.forEach(o => {
          const sd = seg(o.desvio_ms);
          const rel = o.desvio_ms / (o.objetivo_seg * 1000);
          if (rel < 0.12) notas.push('En los ' + o.n + ' intentos de ' + o.objetivo_seg +
            ' s fue parejo (dispersión ' + sd + ' s): aunque tenga sesgo, el sesgo es estable y ' +
            'por lo tanto calibrable.');
          else notas.push('En los ' + o.n + ' intentos de ' + o.objetivo_seg + ' s varió bastante ' +
            '(dispersión ' + sd + ' s). Eso apunta a atención inestable más que a un error de ' +
            'cálculo, y suele importar más que el promedio.');
        });
      } else if (desvio != null) {
        notas.push('La dispersión entre intentos es de ' + seg(desvio) + ' s, pero cada intento ' +
          'fue de una duración distinta, así que no dice si es parejo. Para saberlo hay que ' +
          'repetir el mismo intervalo varias veces en una misma toma.');
      }

      // Corto contra largo: la estrategia de contar se cae en los largos.
      const ens = (d.ensayos || []).filter(e => !e.abandonado);
      if (ens.length >= 2) {
        const ordenados = ens.slice().sort((a, b) => a.objetivo_seg - b.objetivo_seg);
        const corto = ordenados[0], largo = ordenados[ordenados.length - 1];
        if (largo.objetivo_seg >= corto.objetivo_seg * 2) {
          // El error relativo es lo comparable: equivocarse 2 s en 10 no es lo
          // mismo que equivocarse 2 s en 60.
          const relCorto = Math.abs(corto.error_ms) / (corto.objetivo_seg * 1000);
          const relLargo = Math.abs(largo.error_ms) / (largo.objetivo_seg * 1000);
          if (relLargo > relCorto * 2) notas.push('Anduvo bien en el intervalo corto (' +
            corto.objetivo_seg + ' s) y se le fue en el largo (' + largo.objetivo_seg + ' s). ' +
            'Es el patrón típico de quien sostiene con una cuenta y se le cae cuando la cuenta ' +
            'ya no alcanza.');
          else if (relCorto > relLargo * 2) notas.push('Le costó más el intervalo corto que el ' +
            'largo, que es lo inverso de lo habitual. Conviene revisar si entendió la consigna ' +
            'en el primero.');
        }
      }

      const ESTR = { conto:'contó los segundos', sensacion:'se guió por sensación',
                     mezcla:'empezó contando y después lo dejó', otra:'usó otra estrategia' };
      if (d.estrategia) {
        notas.push('Dijo que ' + (ESTR[d.estrategia] || d.estrategia) +
          (d.estrategia_texto ? ' (' + d.estrategia_texto + ')' : '') + '. ' +
          (d.estrategia === 'conto'
            ? 'Con conteo, el resultado mezcla percepción del tiempo con memoria de trabajo.'
            : 'Sin conteo, el resultado se acerca más a percepción del tiempo pura.'));
      }

      if ((d.ensayos || []).some(e => e.abandonado)) notas.push('Algún intento se cerró solo ' +
        'porque no cortó. Eso también es información: conviene mirar si se desconectó.');

      if (previas && previas.length) {
        const antes = previas[previas.length - 1];
        const ma = antes && antes.datos && antes.datos.error_absoluto_medio_ms;
        const mn = d.error_absoluto_medio_ms;
        if (ma != null && mn != null) {
          const delta = seg(mn - ma);
          if (Math.abs(mn - ma) < 1000) notas.push('Respecto de la toma anterior el error casi no ' +
            'se movió.');
          else notas.push('Respecto de la toma anterior el error absoluto cambió ' +
            conSigno(delta) + ' s. Con pocas tomas todavía puede ser variación normal.');
        }
      }

      return notas;
    }
  };

  const TODAS = {};
  [STROOP, CRONOMETRO].forEach(x => { TODAS[x.tipo] = x; });

  function de(tipo){ return TODAS[tipo] || null; }

  // La lectura sugerida de una evaluación concreta, con sus tomas anteriores
  // como contexto. Devuelve null si la prueba no tiene lectura definida.
  function sugerida(ev, previas){
    const l = de(ev && ev.tipo);
    if (!l || !l.leer) return null;
    if (ev.invalida) return null;
    const notas = l.leer(ev, previas || []);
    return (notas && notas.length) ? notas : null;
  }

  // El texto que se copia al campo de interpretación como borrador.
  function borrador(ev, previas){
    const notas = sugerida(ev, previas);
    return notas ? notas.join(' ') : '';
  }

  return { de, sugerida, borrador, todas: TODAS };
})();
