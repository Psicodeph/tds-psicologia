// ============================================================================
//  Conexión
//
//  "Error de conexión" no le sirve a nadie: no distingue quedarse sin
//  internet de que la base esté caída, y esas dos cosas se arreglan de
//  formas distintas. Acá se traduce el fallo a algo accionable y se deja el
//  detalle técnico a mano, para poder decir qué pasó exactamente.
// ============================================================================

window.Conexion = (function(){

  function detalleDe(e){
    if (!e) return '';
    if (typeof e === 'string') return e;
    const partes = [];
    if (e.status) partes.push('estado ' + e.status);
    if (e.name && e.name !== 'Error') partes.push(e.name);
    if (e.message) partes.push(e.message);
    return partes.join(' · ') || String(e);
  }

  // Qué decirle a quien está mirando la pantalla.
  function mensaje(e){
    if (navigator && navigator.onLine === false)
      return 'No hay internet. Revisá la conexión y volvé a intentar.';

    const estado = e && Number(e.status);
    const texto = ((e && e.message) || '').toLowerCase();

    // Un proyecto de Supabase pausado por inactividad responde así, o no
    // responde. Es la causa más habitual de que todo deje de andar de golpe
    // sin que nadie haya tocado nada.
    if (estado === 503 || estado === 504 || estado === 540 ||
        texto.includes('paused') || texto.includes('upstream') ||
        texto.includes('failed to fetch') || texto.includes('networkerror') ||
        texto.includes('load failed'))
      return 'No se pudo contactar la base de datos. Si no se usó en varios días, ' +
             'Supabase pausa el proyecto: entrá a supabase.com, abrí el proyecto y tocá ' +
             '"Restore". Tarda unos minutos.';

    if (estado === 401 || estado === 403)
      return 'La base rechazó la clave de la app. Puede ser que se haya regenerado ' +
             'la clave pública en Supabase.';

    if (estado >= 500)
      return 'La base de datos devolvió un error. Si persiste, mirá el estado del ' +
             'proyecto en supabase.com.';

    return 'No se pudo conectar. Revisá el internet y, si sigue, el estado del ' +
           'proyecto en supabase.com.';
  }

  // Escribe el mensaje en el cartel de error y le cuelga el detalle técnico.
  function mostrar(caja, e){
    const nodo = typeof caja === 'string' ? document.getElementById(caja) : caja;
    if (!nodo) return;
    console.error('Fallo de conexión:', e);
    nodo.textContent = '';
    nodo.appendChild(document.createTextNode(mensaje(e)));

    const det = detalleDe(e);
    if (det) {
      const ver = document.createElement('button');
      ver.type = 'button';
      ver.textContent = 'Ver detalle';
      ver.style.cssText = 'display:block;margin-top:8px;background:none;border:none;padding:0;' +
        'font-family:inherit;font-size:12.5px;font-weight:700;color:inherit;opacity:.75;' +
        'text-decoration:underline;cursor:pointer';
      const linea = document.createElement('div');
      linea.style.cssText = 'display:none;margin-top:6px;font-family:ui-monospace,Menlo,monospace;' +
        'font-size:11.5px;font-weight:600;opacity:.8;word-break:break-word';
      linea.textContent = det;
      ver.addEventListener('click', () => {
        const abierto = linea.style.display === 'block';
        linea.style.display = abierto ? 'none' : 'block';
        ver.textContent = abierto ? 'Ver detalle' : 'Ocultar detalle';
      });
      nodo.appendChild(ver);
      nodo.appendChild(linea);
    }
    nodo.style.display = 'block';
  }

  return { mensaje, detalle: detalleDe, mostrar };
})();
