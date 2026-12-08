// Página a la que lleva el enlace del correo de "He olvidado mi contraseña".
// Al abrirla, supabase-js lee el enlace y abre una sesión temporal; con ella se puede elegir la contraseña nueva.

function mostrarSolo(idZona) {
  for (const id of ['zona-espera', 'zona-invalido', 'zona-formulario']) {
    document.getElementById(id).hidden = id !== idZona;
  }
}

// Supabase avisa con este evento cuando el enlace del correo es correcto
cliente.auth.onAuthStateChange((evento) => {
  if (evento === 'PASSWORD_RECOVERY') mostrarSolo('zona-formulario');
});

// Si pasado un momento no hay ninguna sesión, el enlace no vale
setTimeout(async () => {
  if (!document.getElementById('zona-espera').hidden) {
    const { data } = await cliente.auth.getSession();
    mostrarSolo(data.session ? 'zona-formulario' : 'zona-invalido');
  }
}, 2000);

document.getElementById('form-nueva-clave').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const clave1 = document.getElementById('clave1').value;
  const clave2 = document.getElementById('clave2').value;
  if (clave1.length < 8) {
    avisar('La contraseña debe tener al menos 8 caracteres.', true);
    return;
  }
  if (clave1 !== clave2) {
    avisar('Las dos contraseñas no son iguales.', true);
    return;
  }
  const { error } = await cliente.auth.updateUser({ password: clave1 });
  if (error) {
    avisar('No se pudo cambiar la contraseña: ' + error.message, true);
    return;
  }
  avisar('Contraseña cambiada. Te llevamos a tu página…', false);
  setTimeout(() => location.replace('index.html'), 1800);
});
