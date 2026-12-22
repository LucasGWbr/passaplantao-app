# PassaPlantão

Protótipo de aplicativo móvel para apoiar a passagem de plantão entre equipes de enfermagem.

> Projeto acadêmico em desenvolvimento (Univates). Usa apenas dados fictícios de pacientes.

## Problema

A passagem de plantão concentra informações importantes sobre cada paciente. O PassaPlantão busca registrá-las de forma estruturada e fácil de consultar. Os requisitos foram discutidos com as coordenações de TI e de enfermagem de um hospital.

## Funcionalidades atuais

- Login de usuário
- Lista de pacientes por setor
- Histórico de passagens de cada paciente
- Novo registro em texto, com categoria de status e pendências

## Próximos passos

- Adaptar o formulário ao modelo que a enfermagem já usa
- Avaliar assinatura digital
- Retirar da lista apenas pacientes com alta, sem apagar o histórico

## Stack

React Native, Expo e Supabase (PostgreSQL, autenticação e Row Level Security).
