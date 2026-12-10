param([ValidateSet('Dump','Reload','Click','Fill','Password','Keys','Select','List','Scroll')][string]$Action='Dump',[string]$Target='',[string]$Value='',[long]$WindowHandle=0)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type 'using System;using System.Runtime.InteropServices;public class InventoryUI {[StructLayout(LayoutKind.Explicit,Size=40)] public struct INPUT{[FieldOffset(0)]public uint type;[FieldOffset(8)]public ushort vk;[FieldOffset(10)]public ushort scan;[FieldOffset(12)]public uint flags;}[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")]public static extern void mouse_event(uint flags,uint dx,uint dy,uint data,UIntPtr extra);[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll",SetLastError=true)]public static extern uint SendInput(uint count,INPUT[] input,int size);public static void Type(string text){foreach(char ch in text){INPUT down=new INPUT{type=1,scan=ch,flags=4};INPUT up=new INPUT{type=1,scan=ch,flags=6};if(SendInput(2,new[]{down,up},40)!=2)throw new Exception("No se pudo escribir");}}public static void Scroll(int amount){mouse_event(0x800,0,0,unchecked((uint)amount),UIntPtr.Zero);}}'
[InventoryUI]::SetProcessDPIAware()|Out-Null
function TestInventoryTitle([string]$Name){return $Name -in @('Inventario y reservas','P12 · Inventario')}
if($Action -eq 'List'){
 $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
 foreach($candidate in $windows){if($candidate.Current.ClassName -eq 'Chrome_WidgetWin_1'){
  $names=@($candidate.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::TabItem))|ForEach-Object{$_.Current.Name})
  if(($names -join '|') -match 'Definición P12 Inventario' -and ($names -contains 'Your Repositories') -and (@($names|Where-Object{TestInventoryTitle $_}).Count -eq 1)){[PSCustomObject]@{WindowHandle=$candidate.Current.NativeWindowHandle;Project='Inventario y reservas';VerifiedProjectTabs=$true}|ConvertTo-Json -Compress}
 }}
 return
}
if($WindowHandle -le 0){throw 'Indica el identificador de ventana obtenido con -Action List'}
$window=[System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$WindowHandle)
$tabs=$window.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::TabItem))
if(-not (($tabs|ForEach-Object{$_.Current.Name}) -match 'Definición P12 Inventario') -or -not (($tabs|ForEach-Object{$_.Current.Name}) -contains 'Your Repositories')){throw 'Ventana distinta del inventario'}
$inventoryTabs=@($tabs|Where-Object{TestInventoryTitle $_.Current.Name})
if($inventoryTabs.Count -ne 1){throw 'Se exige una única pestaña de inventario existente'}
$inventoryTab=$inventoryTabs[0]
if(-not $inventoryTab){throw 'No existe la pestaña de inventario autorizada'}
if($inventoryTab.Current.Name -eq 'P12 · Inventario' -and $Action -ne 'Reload'){throw 'El título anterior solo permite recargar la pestaña existente'}
($inventoryTab.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)).Select()
$selected=$tabs|Where-Object{try{($_.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)).Current.IsSelected}catch{$false}}
if(-not (TestInventoryTitle $selected.Current.Name)){throw 'La pestaña seleccionada no es Inventario y reservas'}
$address=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::AutomationIdProperty,'view_1012'))
$url=($address.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)).Current.Value
if($url -notmatch '^(http://)?localhost:3000/?$'){throw 'URL distinta del inventario local'}
[InventoryUI]::SetForegroundWindow([IntPtr]$WindowHandle)|Out-Null
Start-Sleep -Milliseconds 100
if([InventoryUI]::GetForegroundWindow() -ne [IntPtr]$WindowHandle){throw 'Ventana distinta en primer plano'}
$doc=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Document))
$documentDeadline=[DateTime]::UtcNow.AddSeconds(5)
while(-not $doc -and [DateTime]::UtcNow -lt $documentDeadline){Start-Sleep -Milliseconds 100;$doc=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Document))}
if(-not $doc){throw 'El documento de inventario no está disponible todavía'}
function NativeClick($node){
 if(-not $node){throw 'Control no encontrado'}
 if($node.Current.IsOffscreen){
  try{($node.GetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern)).ScrollIntoView()}catch{}
 }
 try{$point=$node.GetClickablePoint()}catch{
  $node.SetFocus()
  $focused=[System.Windows.Automation.AutomationElement]::FocusedElement
  if(($focused.GetRuntimeId() -join ',') -ne ($node.GetRuntimeId() -join ',')){throw 'El foco no pertenece al control esperado'}
  if($node.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button){[System.Windows.Forms.SendKeys]::SendWait(' ')} 
  return
 }
 if([InventoryUI]::GetForegroundWindow() -ne [IntPtr]$WindowHandle){throw 'Se perdió la ventana de inventario'}
 [InventoryUI]::SetCursorPos([int]$point.X,[int]$point.Y)|Out-Null
 [InventoryUI]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[InventoryUI]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
}
if($Action -eq 'Reload'){[System.Windows.Forms.SendKeys]::SendWait('^r');Start-Sleep -Milliseconds 900}
elseif($Action -eq 'Scroll'){
 [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
 $bounds=$doc.Current.BoundingRectangle
 [InventoryUI]::SetCursorPos([int]($bounds.Right-40),[int]($bounds.Top+160))|Out-Null
 if($Value -eq 'down'){[InventoryUI]::Scroll(-720)}elseif($Value -eq 'up'){[InventoryUI]::Scroll(720)}else{throw 'Desplazamiento no reconocido'}
 Start-Sleep -Milliseconds 250
}
elseif($Action -eq 'Keys'){[System.Windows.Forms.SendKeys]::SendWait($Value)}
elseif($Action -ne 'Dump'){
 $type=if($Action -eq 'Click'){[System.Windows.Automation.ControlType]::Button}elseif($Action -eq 'Select'){[System.Windows.Automation.ControlType]::ComboBox}elseif($Target -like '*Cantidad*'){[System.Windows.Automation.ControlType]::Spinner}else{[System.Windows.Automation.ControlType]::Edit}
 $nodes=@($doc.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,$type))|Where-Object{$_.Current.Name -match $Target})
 if($nodes.Count -ne 1){throw "Se esperaba un control único, encontrados: $($nodes.Count)"}
 NativeClick $nodes[0]
 if($Action -eq 'Select'){
  if($Target -eq '^Tipo de movimiento$'){
   if($Value -eq 'Salida'){[System.Windows.Forms.SendKeys]::SendWait('{HOME}{DOWN}{ENTER}')}elseif($Value -eq 'Entrada'){[System.Windows.Forms.SendKeys]::SendWait('{HOME}{ENTER}')}else{throw 'Dirección no reconocida'}
  }elseif($Target -eq '^Rol$'){
   switch($Value){'Operaciones'{[System.Windows.Forms.SendKeys]::SendWait('{HOME}{ENTER}')} 'Comercial'{[System.Windows.Forms.SendKeys]::SendWait('{HOME}{DOWN}{ENTER}')} 'Administración'{[System.Windows.Forms.SendKeys]::SendWait('{HOME}{DOWN}{DOWN}{ENTER}')} default{throw 'Rol no reconocido'}}
  }else{[InventoryUI]::Type($Value);[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')}
  if($Target -in @('^Tipo de movimiento$','^Rol$')){
   Start-Sleep -Milliseconds 100
   $selection=($nodes[0].GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)).Current.Value
   if($selection -ne $Value){throw 'La selección nativa no coincide; no enviar el formulario'}
  }
 }
 if($Action -in @('Fill','Password')){
  [System.Windows.Forms.SendKeys]::SendWait('^a')
  if($Action -eq 'Password'){
   if($Value -notin @('DEMO_OPERATIONS_PASSWORD','DEMO_SALES_PASSWORD','DEMO_ADMIN_PASSWORD')){throw 'Variable no permitida'}
   $line=[IO.File]::ReadAllLines((Join-Path (Get-Location) '.env'))|Where-Object{$_.StartsWith($Value+'=')}|Select-Object -First 1
   $secret=$line.Substring($Value.Length+1).Trim('"',"'")
   [InventoryUI]::Type($secret);$secret=$null;$line=$null
  }else{[InventoryUI]::Type($Value)}
 }
 Start-Sleep -Milliseconds 200
}
if($Action -eq 'Dump'){
 $doc.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)|Where-Object{$_.Current.Name -ne '' -and $_.Current.ControlType -notin @([System.Windows.Automation.ControlType]::Edit,[System.Windows.Automation.ControlType]::Document)}|ForEach-Object{[PSCustomObject]@{Type=$_.Current.ControlType.ProgrammaticName;Name=$_.Current.Name;Offscreen=$_.Current.IsOffscreen}}|ConvertTo-Json -Compress
}else{
 $entry=@{time=[DateTime]::UtcNow.ToString('o');window=$WindowHandle;action=$Action;target=$Target;method='Windows UI Automation y entrada nativa Win32'}
 New-Item -ItemType Directory -Force -Path .local/evidence/interface|Out-Null
 $entry|ConvertTo-Json -Compress|Add-Content -LiteralPath .local/evidence/interface/native-ui.jsonl -Encoding UTF8
 Write-Output ('Acción nativa completada: '+$Action+' '+$Target)
}
