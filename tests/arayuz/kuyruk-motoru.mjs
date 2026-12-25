// Izleme kuyrugu testleri icin: gercek motor + iki seridi sirayla kosan `drain` (P2 oncesi tek suruculu dongunun yerine).
export function motorKur(createWatchedOutbox, ports) {
  const motor = createWatchedOutbox(ports);
  let ucus = null;
  motor.drain = () => ucus ??= motor.kaymakaYaz().then(() => motor.traktaYaz()).finally(() => { ucus = null; });
  return motor;
}
