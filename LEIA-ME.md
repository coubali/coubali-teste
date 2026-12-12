# COUBALI | Prévia de teste no Railway

Projeto de destino: 29b8fb7e-e29d-4721-9eb0-71e3862af7ac.

Esta cópia usa o catálogo fictício. O checkout registra solicitações de teste e mostra um resumo, sem abrir o WhatsApp ou enviar mensagens.

No Railway, use Node.js 24, gere um domínio do Railway e anexe um volume ao serviço. A aplicação usa PORT, RAILWAY_PUBLIC_DOMAIN e RAILWAY_VOLUME_MOUNT_PATH fornecidos pelo Railway. A verificação de saúde responde em /saude.

Adicione duas variáveis privadas do serviço, com valores distintos e fortes, de pelo menos 16 caracteres. COUBALI_REVIEW_PASSWORD é a senha da prévia. COUBALI_STAFF_CODE é o código adicional da equipe. Mantenha os valores fora do ZIP, do repositório e do chat. A aplicação para na inicialização se a configuração estiver incompleta.

O usuário da prévia é coubali. A vitrine fica em / e o painel em /equipe no domínio gerado. O arquivo SQLite é criado no volume com produtos fictícios. O pacote contém apenas a aplicação e suas imagens, sem o banco da prévia local.
