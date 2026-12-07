export async function reservationWebFlow(page,setup,credentials) {
  async function login(username,password){
    await page.locator('input[name="username"], .session').first().waitFor({state:'visible'});
    if(await page.locator('.session').count()){
      await page.getByRole('button',{name:'Cerrar sesión',exact:true}).dispatchEvent('click');
    }
    await page.getByLabel('Usuario',{exact:true}).waitFor({state:'visible'});
    await page.getByLabel('Usuario',{exact:true}).fill(username);
    await page.getByLabel('Contraseña',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Entrar al inventario',exact:true}).dispatchEvent('click');
    await page.getByRole('heading',{name:'Catálogo de productos',exact:true}).waitFor({state:'visible'});
    await page.locator('.sidebar').getByRole('button',{name:/Reservas/}).dispatchEvent('click');
    await page.getByRole('heading',{name:'Reservas de existencias',exact:true}).waitFor({state:'visible'});
  }
  async function lineState(sku){
    const row=page.getByRole('row').filter({hasText:sku});
    return {
      physical:Number(await row.locator('td').nth(2).textContent()),
      reserved:Number(await row.locator('td').nth(3).textContent()),
      available:Number(await row.locator('td').nth(4).textContent()),
    };
  }
  async function expectLine(sku,reserved,available){
    const row=page.getByRole('row').filter({hasText:sku});
    await row.locator('td').nth(3).filter({hasText:new RegExp('^'+reserved+'$')}).waitFor({state:'visible'});
    await row.locator('td').nth(4).filter({hasText:new RegExp('^'+available+'$')}).waitFor({state:'visible'});
  }
  await login('comercial',credentials.sales);
  await page.getByRole('button',{name:'+ Nueva reserva',exact:true}).dispatchEvent('click');
  await page.getByLabel('Producto línea 1',{exact:true}).selectOption(setup.products[0].id);
  await page.getByLabel('Cantidad línea 1',{exact:true}).fill('3');
  await page.getByRole('button',{name:'Añadir línea',exact:true}).dispatchEvent('click');
  await page.getByLabel('Producto línea 2',{exact:true}).selectOption(setup.products[1].id);
  await page.getByLabel('Cantidad línea 2',{exact:true}).fill('2');
  await page.getByLabel('Motivo de reserva',{exact:true}).fill(setup.reason);
  await page.getByRole('button',{name:'Crear reserva',exact:true}).dispatchEvent('click');
  await page.getByRole('heading',{name:'Detalle de reserva',exact:true}).waitFor({state:'visible'});
  await page.getByLabel('Estado de reserva',{exact:true}).filter({hasText:/^Activa$/}).waitFor({state:'visible'});
  await expectLine(setup.products[0].sku,3,7);
  await expectLine(setup.products[1].sku,2,6);
  const created={a:await lineState(setup.products[0].sku),b:await lineState(setup.products[1].sku)};
  const cancelledReference=(await page.getByRole('heading',{name:/^Reserva [a-f0-9]{8}$/}).textContent()).split(' ')[1];
  await page.getByLabel('Motivo de cancelación',{exact:true}).fill('Liberación exacta del recorrido web');
  await page.getByRole('button',{name:'Cancelar reserva',exact:true}).dispatchEvent('click');
  await page.getByLabel('Estado de reserva',{exact:true}).filter({hasText:/^Cancelada$/}).waitFor({state:'visible'});
  await expectLine(setup.products[0].sku,0,10);
  await expectLine(setup.products[1].sku,0,8);
  await page.getByRole('cell',{name:'Creación',exact:true}).waitFor({state:'visible'});
  await page.getByRole('cell',{name:'Cancelación',exact:true}).waitFor({state:'visible'});
  const cancelled={a:await lineState(setup.products[0].sku),b:await lineState(setup.products[1].sku)};
  // Reserva activa adicional para comprobar solo lectura sin depender de un estado terminal.
  await page.getByRole('button',{name:'Volver a reservas',exact:true}).dispatchEvent('click');
  await page.getByRole('button',{name:'+ Nueva reserva',exact:true}).dispatchEvent('click');
  await page.getByRole('button',{name:'Quitar línea 2',exact:true}).dispatchEvent('click');
  await page.getByLabel('Cantidad línea 1',{exact:true}).fill('1');
  await page.getByLabel('Motivo de reserva',{exact:true}).fill(setup.reason+' lectura');
  await page.getByRole('button',{name:'Crear reserva',exact:true}).dispatchEvent('click');
  await page.getByRole('heading',{name:'Detalle de reserva',exact:true}).waitFor({state:'visible'});
  await expectLine(setup.products[0].sku,1,9);
  const activeReference=(await page.getByRole('heading',{name:/^Reserva [a-f0-9]{8}$/}).textContent()).split(' ')[1];
  await login('operaciones',credentials.operations);
  if(await page.getByRole('button',{name:'+ Nueva reserva',exact:true}).count())throw new Error('Alta visible para Operaciones');
  await page.getByRole('row').filter({hasText:activeReference}).getByRole('button',{name:/Ver reserva/}).dispatchEvent('click');
  await page.getByRole('heading',{name:'Detalle de reserva',exact:true}).waitFor({state:'visible'});
  await page.getByLabel('Estado de reserva',{exact:true}).filter({hasText:/^Activa$/}).waitFor({state:'visible'});
  await expectLine(setup.products[0].sku,1,9);
  if(await page.getByRole('button',{name:'Cancelar reserva',exact:true}).count())throw new Error('Cancelación visible para Operaciones');
  await page.getByText('Solo lectura: Operaciones consulta reservas; no puede crearlas ni cancelarlas.',{exact:true}).waitFor({state:'visible'});
  return {created,cancelled,cancelledReference,activeReference,operationsReadOnly:true,
    activeReadOnly:await lineState(setup.products[0].sku),interaction:'Formularios y navegación con dispatchEvent en pestaña existente; puntero y teclado nativos no acreditados íntegramente',
    url:page.url(),browser:page.context().browser()?.version(),build:await page.locator('script[type="module"]').getAttribute('src')};
}
