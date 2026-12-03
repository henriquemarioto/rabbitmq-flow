# Política de segurança

## Reportando vulnerabilidades

Não abra issue pública para falhas de segurança. Use o
[reporte privado do GitHub](../../security/advisories/new) (aba **Security → Report a vulnerability**).
Responderemos assim que possível e combinaremos a divulgação depois da correção.

## Modelo de ameaça (resumo)

O dashboard guarda credenciais do RabbitMQ e pode alterar o broker. Ele **não** foi feito para ficar
exposto à internet sem proteção:

- Defina `AUTH_USERNAME`/`AUTH_PASSWORD` ou coloque o dashboard atrás de um proxy com autenticação
  (OAuth2 Proxy, Cloudflare Access, VPN…). Sem isso, qualquer pessoa com acesso à porta controla o que o usuário do RabbitMQ permite.
- Use HTTPS (TLS no proxy reverso): o Basic auth trafega em texto se a conexão não for criptografada.
- Use um usuário do RabbitMQ com o **mínimo de permissões** no vhost. Para só visualizar, combine
  `READ_ONLY=true` com um usuário de tag `monitoring` e permissões apenas de leitura.
- O conteúdo das mensagens (espiar fila, log de eventos) aparece no navegador de quem acessa o dashboard.

Proteções embutidas: recursos não criados pelo app são somente leitura por padrão, `PROTECTED_RESOURCES`,
confirmação digitando o nome para apagar/esvaziar, header anti-CSRF nas escritas e headers contra clickjacking.
