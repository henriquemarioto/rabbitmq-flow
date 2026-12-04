import { deleteVhost, recreateVhost } from './management';

/** Vhost limpo antes dos testes e apagado no fim (a função retornada é o teardown). */
export default async function globalSetup() {
  await recreateVhost();
  return async () => {
    await deleteVhost();
  };
}
