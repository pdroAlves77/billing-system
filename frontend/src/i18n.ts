export type Language = 'pt-BR' | 'en'
export const defaultLanguage: Language = 'pt-BR'

const pt = {
  brand: 'Pagamentos',
  title: 'Cobrança avulsa',
  intro: 'Crie uma cobrança em reais e acompanhe o status do pagamento.',
  demo: 'Demonstração · nenhum pagamento real',
  localDemo: 'Modo demonstração · nenhum pagamento real',
  language: 'Idioma',
  portuguese: 'Português do Brasil',
  english: 'Inglês',
  dark: 'Ativar modo escuro',
  light: 'Ativar modo claro',
  customer: 'Cliente',
  fixedCustomer: 'Cliente fixo',
  amount: 'Valor da cobrança',
  amountPlaceholder: '0,00',
  currency: 'R$',
  dueDate: 'Data de vencimento',
  calendar: 'Escolher vencimento no calendário',
  datePlaceholder: 'dd-mm-aaaa',
  create: 'Criar cobrança',
  creating: 'Criando cobrança…',
  newCharge: 'Nova cobrança',
  clearDemo: 'Limpar demo',
  summary: 'Resumo da cobrança',
  created: 'Cobrança criada',
  status: { PENDENTE: 'PENDENTE', RECEBIDA: 'RECEBIDA' },
  reference: 'Referência',
  confirmed: 'Recebimento confirmado na demonstração.',
  stillPending: 'Consulta concluída. A cobrança ainda está pendente.',
  hint: 'Aguarde 10 segundos e atualize o status para ver o recebimento simulado.',
  refresh: 'Atualizar status',
  refreshing: 'Atualizando…',
  emptyTitle: 'Sua cobrança aparecerá aqui',
  emptyDescription: 'Após a criação, você poderá consultar o valor, a referência e o status.',
  errors: {
    invalidAmount: 'Informe um valor positivo, com até 17 dígitos inteiros e duas casas decimais.',
    invalidDate: 'Informe uma data de vencimento válida.',
    pastDate: 'Escolha um vencimento para hoje ou uma data futura.',
    invalidCustomer: 'O cliente informado não foi encontrado.',
    invalidCurrency: 'A cobrança deve ser em reais (BRL).',
    invalidRequest: 'Confira os dados da cobrança e tente novamente.',
    create: 'Não foi possível criar a cobrança. Verifique a conexão e tente novamente.',
    refresh: 'Não foi possível atualizar o status. Tente novamente.',
    save: 'Não foi possível salvar a demonstração. Permita o armazenamento neste navegador.',
    reset: 'Não foi possível limpar a cobrança neste navegador.',
    notFound: 'Cobrança não encontrada. Tente novamente.',
  },
}

type Messages = typeof pt
export type ErrorKey = keyof Messages['errors']

const en: Messages = {
  brand: 'Payments',
  title: 'One-time charge',
  intro: 'Create a charge in Brazilian reais and track its payment status.',
  demo: 'Demo mode. No real payments.',
  localDemo: 'Demo mode. No real payments.',
  language: 'Language',
  portuguese: 'Brazilian Portuguese',
  english: 'English',
  dark: 'Switch to dark mode',
  light: 'Switch to light mode',
  customer: 'Customer',
  fixedCustomer: 'Fixed customer',
  amount: 'Charge amount',
  amountPlaceholder: '0.00',
  currency: 'BRL',
  dueDate: 'Due date',
  calendar: 'Choose a date on the calendar',
  datePlaceholder: 'dd-mm-yyyy',
  create: 'Create a charge',
  creating: 'Creating charge…',
  newCharge: 'New charge',
  clearDemo: 'Clear demo',
  summary: 'Charge summary',
  created: 'Charge created',
  status: { PENDENTE: 'Pending', RECEBIDA: 'Payment received' },
  reference: 'Reference',
  confirmed: 'This payment was simulated.',
  stillPending: 'The payment is still pending.',
  hint: 'Wait 10 seconds, then refresh the status to see the simulated payment.',
  refresh: 'Refresh status',
  refreshing: 'Refreshing…',
  emptyTitle: 'Your charge will appear here',
  emptyDescription: 'Once you create a charge, you’ll see its amount, reference and status here.',
  errors: {
    invalidAmount: 'Enter a positive amount with up to 17 digits before the decimal point and two after it.',
    invalidDate: 'Enter a valid due date.',
    pastDate: 'Choose today or a future date.',
    invalidCustomer: 'Customer not found.',
    invalidCurrency: 'The charge must be in Brazilian reais (BRL).',
    invalidRequest: 'Check the charge details and try again.',
    create: 'Could not create the charge. Check your connection and try again.',
    refresh: 'Could not refresh the status. Please try again.',
    save: 'Could not save the demo. Allow this browser to store site data.',
    reset: 'Could not clear the demo in this browser.',
    notFound: 'Charge not found. Please try again.',
  },
}

export const messages: Record<Language, Messages> = { 'pt-BR': pt, en }

// O calendário nativo e a API usam ISO. O campo de texto usa DD-MM-YYYY nos dois idiomas.
export function reverseDateParts(value: string): string {
  return value.split('-').reverse().join('-')
}

export function dateAsTyped(value: string): string {
  return value.replace(/^(\d{2})(\d)/, '$1-$2').replace(/^(\d{2}-\d{2})(\d)/, '$1-$2')
}

// Troca somente o separador decimal, inclusive durante a digitação de "25,".
export function displayAmountInput(value: string, language: Language): string {
  if (!/^\s*\d*[.,]\d*\s*$/.test(value)) return value
  return value.replace(/[.,]/, language === 'pt-BR' ? ',' : '.')
}
