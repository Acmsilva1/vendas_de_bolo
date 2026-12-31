import React, { useCallback, useEffect, useRef, useState } from 'react';
import { playBellClick, playOrderSuccess, prepareSound } from '../../lib/soundEffects';
import { motion, AnimatePresence } from 'motion/react';
import { CartItem, Order } from '../../types';
import { reservationClock } from '../../reservations';
import { CatalogImage } from '../catalog/CatalogImage';
import { OrderReceiptReveal } from './OrderReceiptReveal';
import { pendingOrderKey, clearPendingOrder } from '../../orderRequest';
import { createOrderPdf, loadOrderPdfLogo } from '../../orderPdf';
import { X, Send, ShoppingCart, Trash2, CheckCircle, MapPin, Phone, User, FileText, Download, CreditCard, Copy, Minus, Plus, ArrowLeft, Check, QrCode, PackageCheck, ShieldCheck } from 'lucide-react';

interface OrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  onRemoveItem: (cakeId: number) => void;
  onUpdateQuantity: (cakeId: number, qty: number) => void;
  onOrderSuccess: (order: Order) => void;
  reservationBusy?: boolean;
  reservationNow?: number;
  reservationVersion?: number;
  cartToken?: string;
  onRenewItem?: (item: CartItem) => void;
  onRefreshReservation?: () => Promise<void>;
}

const money = (value: number) => Number(value || 0).toFixed(2).replace('.', ',');

const downloadOrderPdf = async (order: Order): Promise<void> => {
  const logo = await loadOrderPdfLogo();
  const url = URL.createObjectURL(new Blob([createOrderPdf(order, logo)], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'comprovante-delicias-da-ju.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const OrderModal: React.FC<OrderModalProps> = ({
  isOpen,
  onClose,
  cart,
  onRemoveItem,
  onUpdateQuantity,
  onOrderSuccess, reservationBusy = false, reservationNow = Date.now(), reservationVersion = 0, cartToken = '', onRenewItem, onRefreshReservation
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryBlock, setDeliveryBlock] = useState('');
  const [deliveryApartment, setDeliveryApartment] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'credito'>('credito');
  const [pixCopied, setPixCopied] = useState(false);
  const [pixCopyFailed, setPixCopyFailed] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [retryUncertain, setRetryUncertain] = useState(false);
  const [submittedOrder, setSubmittedOrder] = useState<Order | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<1 | 2 | 3>(1);
  const autoDownloadedOrderRef = useRef<Order['id'] | null>(null);
  const requestRef = useRef<{ payload: string; key: string; token: string } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const handleResetAndClose = useCallback(() => {
    if (requestRef.current) { onClose(); return; }
    autoDownloadedOrderRef.current = null;
    setSubmittedOrder(null);
    setCustomerName('');
    setCustomerPhone('');
    setDeliveryBlock('');
    setDeliveryApartment('');
    setNotes('');
    setPaymentMethod('credito');
    setPixCopied(false);
    setPixCopyFailed(false);
    setErrorMessage('');
    setCheckoutStep(1);
    onClose();
  }, [onClose]);

  const closeHandlerRef = useRef(handleResetAndClose);
  closeHandlerRef.current = handleResetAndClose;

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    const focusFrame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeHandlerRef.current();
        return;
      }

      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable: HTMLElement[] = [];
      dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ).forEach(element => {
        if (element.offsetParent !== null) focusable.push(element);
      });
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [isOpen]);

  const hasActiveItems = cart.some(item => item.status !== 'expired');
  const cartIsEmpty = cart.length === 0;

  useEffect(() => {
    if (!isOpen) autoDownloadedOrderRef.current = null;
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) setCheckoutStep(1);
  }, [isOpen]);

  useEffect(() => {
    if (cartIsEmpty || !hasActiveItems) setCheckoutStep(1);
  }, [cartIsEmpty, hasActiveItems]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [checkoutStep, isOpen, submittedOrder]);

  if (!isOpen) return null;

  const activeCart = cart.filter(item => item.status !== 'expired');
  const totalAmount = activeCart.reduce((sum, item) => sum + item.cake.price * item.quantity, 0);
  const emptyCartTips = [
    'Que tal experimentar o Bolo de Fubá? É simples, caseiro e combina com qualquer café.',
    'O Bolo de Laranja é uma escolha leve e perfumada para adoçar o dia.',
    'Complete seu pedido com um salgado ou uma sobremesa.',
    'Comece pelo seu sabor favorito e monte seu pedido do jeitinho que quiser.'
  ];
  const emptyCartTip = emptyCartTips[Math.floor(Date.now() / 60000) % emptyCartTips.length];

  const changeStep = (next: 1 | 2 | 3) => {
    if (isLoading) return;
    if (next > checkoutStep && (reservationBusy || activeCart.length === 0)) return;
    setCheckoutStep(next);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const recovering = Boolean(retryUncertain && requestRef.current);
    if (checkoutStep !== 3 && !recovering) return;
    setErrorMessage('');

    if (!recovering && (!customerName.trim() || !customerPhone.trim())) {
      setErrorMessage('Por favor, informe seu nome e telefone para contato.');
      return;
    }

    const phoneDigits = customerPhone.replace(/\D/g, '');
    if (!recovering && !/^27\d{8,9}$/.test(phoneDigits)) {
      setErrorMessage('Informe um WhatsApp válido do Espírito Santo com DDD 27.');
      return;
    }

    if (!recovering && (!deliveryBlock.trim() || !deliveryApartment.trim())) {
      setErrorMessage('Por favor, informe o bloco e o apartamento.');
      return;
    }

    if (reservationBusy || isLoading) return;
    if (activeCart.length === 0 && !requestRef.current) {
      setErrorMessage('Nenhum item com reserva ativa. Volte à sacola para reservar novamente.');
      return;
    }

    prepareSound();
    setIsLoading(true);

    try {
      const payload = {
        customer_name: customerName.trim(),
        customer_phone: phoneDigits,
        delivery_block: deliveryBlock.trim(),
        delivery_apartment: deliveryApartment.trim(),
        notes: notes.trim(),
        payment_method: paymentMethod,
        reservation_version: reservationVersion,
        items: activeCart.map(item => ({
          cake_id: item.cake.id,
          quantity: item.quantity
        }))
      };

      if (!recovering) {
        autoDownloadedOrderRef.current = null;
        const body = JSON.stringify(payload);
        const key = await pendingOrderKey(body);
        requestRef.current = { payload: body, key, token: cartToken };
      }
      const { payload: body, key, token: requestToken } = requestRef.current!;
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, 'X-Cart-Token': requestToken },
        body
      });

      const data = await res.json();

      if (!res.ok || !data.order) {
        if (res.status >= 400 && res.status < 500) { requestRef.current = null; clearPendingOrder(); }
        throw new Error(data.error || 'Falha ao registrar pedido.');
      }

      requestRef.current = null;
      clearPendingOrder();
      setRetryUncertain(false);
      setPixCopied(false);
      setPixCopyFailed(false);
      setSubmittedOrder(data.order);
      const confirmedOrder: Order = data.order;
      playOrderSuccess();
      if (autoDownloadedOrderRef.current !== confirmedOrder.id) {
        autoDownloadedOrderRef.current = confirmedOrder.id;
        try {
          void downloadOrderPdf(confirmedOrder).catch(() => {});
        } catch {}
      }
      onOrderSuccess(data.order);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar pedido.';
      setErrorMessage(msg);
      setRetryUncertain(Boolean(requestRef.current));
      void onRefreshReservation?.();
    } finally {
      setIsLoading(false);
    }
  };

  const pixCopyPaste = submittedOrder?.pix_payload || '';

  const submittedItemCount = submittedOrder ? submittedOrder.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0) : 0;
  const submittedSubtotal = submittedOrder ? submittedOrder.items.reduce((sum, item) => sum + Number(item.subtotal || 0), 0) : 0;

  const handleCopyPix = async () => {
    if (!pixCopyPaste) return;
    setPixCopyFailed(false);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard indisponível');
      await navigator.clipboard.writeText(pixCopyPaste);
      setPixCopied(true);
    } catch {
      const field = document.getElementById('order-pix-copy-paste') as HTMLTextAreaElement | null;
      let copied = false;
      if (field) {
        field.focus();
        field.select();
        try { copied = document.execCommand('copy'); } catch { copied = false; }
      }
      setPixCopied(copied);
      setPixCopyFailed(!copied);
    }
  };

  const handleDownloadPdf = async () => {
    if (!submittedOrder) return;
    await downloadOrderPdf(submittedOrder);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-violet-950/35 sm:backdrop-blur-sm">
      <motion.div
        ref={dialogRef}
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-modal-title"
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-violet-100 bg-white text-slate-900 shadow-2xl"
      >
        {/* Cabeçalho do Modal */}
        <div className="flex items-center justify-between gap-2 shrink-0 px-3.5 py-2 sm:px-5 sm:py-3 border-b border-violet-100 bg-gradient-to-r from-rose-50 to-violet-50">
          <div className="flex min-w-0 items-center space-x-2.5">
            <div className="p-1.5 sm:p-2 rounded-xl bg-pink-500/20 text-pink-600 border border-pink-400/30">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div>
              <h2 id="order-modal-title" className="text-base sm:text-lg leading-tight font-serif font-bold text-pink-800">
                {submittedOrder ? 'Reserva confirmada!' : 'Finalizar Pedido'}
              </h2>
              <p className={submittedOrder ? "text-xs text-slate-600" : "hidden sm:block text-xs text-slate-600"}>
                {submittedOrder
                  ? 'Seu pedido já foi enviado ao vendedor'
                  : 'Delícias da Jú • Bolos e Sobremesas'}
              </p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={handleResetAndClose}
            aria-label="Fechar finalização do pedido"
            className="shrink-0 min-h-9 min-w-9 p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-violet-50 transition-colors"
          >
            <X className="mx-auto w-5 h-5" />
          </button>
        </div>

        {!submittedOrder && cart.length > 0 && (
          <ol className="grid shrink-0 grid-cols-3 gap-1.5 border-b border-violet-100 px-3.5 py-2 sm:px-5 text-[11px] sm:text-xs" aria-label="Etapas do pedido">
            {['Pedido', 'Pagamento', 'Entrega'].map((label, index) => (
              <li key={label} aria-current={checkoutStep === index + 1 ? 'step' : undefined} className="min-w-0">
                <span aria-hidden="true" className={'mb-1 block h-1.5 rounded-full ' + (checkoutStep >= index + 1 ? 'bg-pink-600' : 'bg-violet-100')} />
                <span className={'block text-center leading-none ' + (checkoutStep === index + 1 ? 'font-bold text-pink-700' : 'font-medium text-slate-500')}>
                  {index + 1}/3 {label}
                </span>
              </li>
            ))}
          </ol>
        )}

        {/* Corpo do Modal */}
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:p-5">
          {/* Tela de sucesso da reserva */}
          {submittedOrder ? (
            <OrderReceiptReveal key={submittedOrder.id}>
            <div className="space-y-4 text-left">
              <section className="rounded-2xl border border-pink-100 bg-gradient-to-br from-pink-50 via-white to-violet-50 px-4 py-5 text-center sm:px-6">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-pink-200 bg-white text-pink-600 shadow-sm ring-4 ring-pink-100/70">
                  <CheckCircle className="h-8 w-8" />
                </div>
                <h3 className="mt-4 text-2xl font-serif font-bold tracking-tight text-pink-800 sm:text-3xl">
                  Recebemos seu pedido!
                </h3>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-600">
                  {submittedOrder.customer_name?.trim() ? `Obrigado, ${submittedOrder.customer_name.trim().split(/\s+/)[0]}!` : 'Obrigado pela preferência!'} Sua reserva está guardada com carinho.
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="min-w-0 rounded-xl border border-white bg-white/80 px-2 py-2">
                    <p className="text-[11px] text-slate-500">Itens reservados</p>
                    <p className="text-sm font-semibold text-slate-800">
                      {submittedItemCount} {submittedItemCount === 1 ? 'unidade' : 'unidades'}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-xl border border-white bg-white/80 px-2 py-2">
                    <p className="text-[11px] text-slate-500">Total da reserva</p>
                    <p className="text-sm font-bold tabular-nums text-pink-700">R$ {money(submittedOrder.total_amount)}</p>
                  </div>
                </div>
              </section>

              <div className="flex items-start gap-3 rounded-xl border border-violet-100 bg-violet-50/60 p-3 text-sm text-slate-700">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
                <p className="leading-relaxed">Em breve, entraremos em contato pelo seu WhatsApp para informar o prazo e combinar a entrega em sua residência.</p>
              </div>

              {submittedOrder.payment_method === 'pix' && (
                pixCopyPaste ? (
                  <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white" aria-labelledby="order-pix-title">
                    <div className="p-3.5 sm:p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 id="order-pix-title" className="flex items-center gap-2 text-lg font-serif font-bold text-emerald-800">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                            <QrCode className="h-4 w-4" />
                          </span>
                          Pagamento via PIX
                        </h3>
                        <span className="shrink-0 rounded-full border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Pague antes da entrega</span>
                      </div>

                      <div className="mt-3 rounded-xl border border-emerald-100 bg-white p-3">
                        <p className="text-[11px] font-medium text-slate-500">Valor a pagar</p>
                        <p className="text-2xl font-serif font-bold tabular-nums text-emerald-700">R$ {money(submittedOrder.total_amount)}</p>
                      </div>

                      <label htmlFor="order-pix-copy-paste" className="mt-3 block text-xs font-semibold text-emerald-800">
                        PIX Copia e Cola
                      </label>
                      <textarea
                        id="order-pix-copy-paste"
                        readOnly
                        value={pixCopyPaste}
                        rows={3}
                        spellCheck={false}
                        onFocus={e => e.currentTarget.select()}
                        className="mt-1.5 block w-full resize-none break-all rounded-xl border border-dashed border-emerald-300 bg-white p-3 font-mono text-xs leading-relaxed text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
                      />

                      <button
                        type="button"
                        onClick={handleCopyPix}
                        className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-base font-semibold text-white shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 sm:text-sm ${pixCopied ? 'bg-emerald-800 hover:bg-emerald-800' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                      >
                        {pixCopied ? <Check className="h-5 w-5 shrink-0" /> : <Copy className="h-5 w-5 shrink-0" />}
                        {pixCopied ? 'Código PIX copiado!' : 'Copiar código PIX'}
                      </button>
                      <p role="status" aria-live="polite" className={`mt-2 text-center text-xs leading-relaxed ${pixCopyFailed ? 'font-medium text-amber-800' : pixCopied ? 'font-medium text-emerald-800' : 'text-slate-600'}`}>
                        {pixCopyFailed
                          ? 'Não foi possível copiar automaticamente. Toque no código acima, selecione todo o texto e copie.'
                          : pixCopied
                            ? 'Agora abra o aplicativo do seu banco e use a opção PIX Copia e Cola.'
                            : 'Copie o código e cole no aplicativo do seu banco. Confira o valor antes de concluir.'}
                      </p>
                    </div>
                  </section>
                ) : (
                  <section className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
                    <p className="font-semibold">Pagamento via PIX</p>
                    <p className="mt-1 text-xs leading-relaxed">Chave PIX ainda não configurada pela loja. O vendedor enviará os dados de pagamento pelo WhatsApp.</p>
                  </section>
                )
              )}

              <section className="overflow-hidden rounded-2xl border border-pink-100 bg-white shadow-sm" aria-labelledby="order-summary-title">
                <div className="flex items-center gap-2.5 border-b border-pink-100 bg-gradient-to-r from-pink-50 to-violet-50 px-3.5 py-3 sm:px-4">
                  <PackageCheck className="h-5 w-5 shrink-0 text-pink-600" />
                  <h3 id="order-summary-title" className="text-lg font-serif font-bold text-pink-800">Resumo da sua reserva</h3>
                </div>
                <ul className="divide-y divide-violet-100 px-3.5 sm:px-4">
                  {submittedOrder.items.map((item, index) => (
                    <li key={item.id ?? `${item.cake_id ?? 'item'}-${index}`} className="flex items-start justify-between gap-3 py-3">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="mt-0.5 shrink-0 rounded-md bg-violet-50 px-1.5 py-0.5 text-xs font-bold tabular-nums text-violet-700">{item.quantity}×</span>
                        <div className="min-w-0">
                          <p className="break-words text-sm font-medium text-slate-800">{item.cake_name}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">R$ {money(item.unit_price)} por unidade</p>
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-800">R$ {money(item.subtotal)}</span>
                    </li>
                  ))}
                </ul>
                <div className="border-t border-dashed border-pink-200 px-3.5 py-3 sm:px-4">
                  {submittedOrder.items.length > 0 && (
                    <div className="mb-2 flex items-center justify-between gap-3 text-xs text-slate-600">
                      <span>Subtotal</span>
                      <span className="tabular-nums">R$ {money(submittedSubtotal)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-pink-50 px-3 py-2.5">
                    <span className="font-serif text-base font-bold text-pink-800">Total</span>
                    <span className="font-serif text-xl font-bold tabular-nums text-pink-700">R$ {money(submittedOrder.total_amount)}</span>
                  </div>
                </div>
                <dl className="grid grid-cols-1 gap-2 px-3.5 pb-3.5 sm:grid-cols-2 sm:px-4 sm:pb-4">
                  <div className="min-w-0 rounded-xl border border-violet-100 bg-violet-50/50 p-3">
                    <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                      <CreditCard className="h-3.5 w-3.5 text-pink-600" />
                      Forma de pagamento
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-800">
                      {submittedOrder.payment_method === 'pix' ? 'PIX' : 'Débito/crédito por aproximação'}
                    </dd>
                    {submittedOrder.payment_method !== 'pix' && (
                      <dd className="mt-0.5 text-xs text-slate-600">Crédito ou débito por aproximação na entrega.</dd>
                    )}
                  </div>
                  <div className="min-w-0 rounded-xl border border-violet-100 bg-violet-50/50 p-3">
                    <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                      <MapPin className="h-3.5 w-3.5 text-pink-600" />
                      Entrega
                    </dt>
                    <dd className="mt-1 break-words text-sm font-semibold text-slate-800">
                      {[
                        submittedOrder.delivery_block?.trim() ? `Bloco ${submittedOrder.delivery_block.trim()}` : '',
                        submittedOrder.delivery_apartment?.trim() ? `Apto ${submittedOrder.delivery_apartment.trim()}` : ''
                      ].filter(Boolean).join(' • ') || 'A combinar'}
                    </dd>
                  </div>
                  {submittedOrder.notes?.trim() && (
                    <div className="min-w-0 rounded-xl border border-violet-100 bg-white p-3 sm:col-span-2">
                      <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                        <FileText className="h-3.5 w-3.5 text-pink-600" />
                        Observações
                      </dt>
                      <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{submittedOrder.notes.trim()}</dd>
                    </div>
                  )}
                </dl>
              </section>

              <button
                type="button"
                onClick={handleDownloadPdf}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-pink-200 bg-white px-4 py-3 text-sm font-semibold text-pink-700 transition-colors hover:bg-pink-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400"
              >
                <Download className="h-4 w-4 shrink-0" />
                Baixar comprovante
              </button>
            </div>
            </OrderReceiptReveal>
          ) : (
            /* Formulário de Pedido */
            <form
              id="checkout-order-form"
              onSubmit={handleSubmitOrder}
              onKeyDown={e => {
                if (e.key === 'Enter' && checkoutStep !== 3 && (e.target instanceof HTMLInputElement)) e.preventDefault();
              }}
            >
              {checkoutStep === 1 && (
                <section className="space-y-2.5" aria-label="Seu pedido">
                  <h3 className="sr-only">Sua sacola</h3>
                  {cart.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-pink-200 bg-pink-50/60 p-5 text-center">
                      <ShoppingCart className="mx-auto h-10 w-10 text-pink-400" />
                      <p className="mt-3 text-sm font-bold text-slate-800">Seu carrinho está vazio</p>
                      <p className="mt-1 text-xs text-slate-600">Escolha um sabor no cardápio para começar seu pedido.</p>
                      <p className="mt-3 rounded-xl bg-white/80 px-3 py-2 text-xs font-medium text-pink-700">{emptyCartTip}</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {cart.map(item => (
                        <div key={item.cake.id} className={'flex items-start gap-2.5 rounded-xl border p-2 sm:p-3 ' + (item.status === 'expired' ? 'bg-red-50 border-red-200' : 'bg-violet-50/60 border-violet-200/60')}>
                          <CatalogImage
                            src={item.cake.image_url}
                            category={item.cake.category}
                            alt=""
                            className="h-12 w-12 sm:h-14 sm:w-14 rounded-lg object-cover shrink-0"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className={'min-w-0 text-xs sm:text-sm font-semibold leading-snug break-words ' + (item.status === 'expired' ? 'text-red-700 line-through decoration-red-600 decoration-2' : 'text-slate-800')}>
                                {item.cake.name}
                              </p>
                              <span className={'shrink-0 text-xs sm:text-sm font-bold tabular-nums ' + (item.status === 'expired' ? 'text-red-700 line-through decoration-red-600' : 'text-pink-700')}>
                                R$ {money(item.cake.price * item.quantity)}
                              </span>
                            </div>
                            {item.cake.selected_coverage && (
                              <p className="text-[11px] font-medium text-pink-700">Cobertura: {item.cake.selected_coverage.name}</p>
                            )}
                            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                              <div className="flex items-center rounded-lg border border-violet-200 bg-white" role="group" aria-label={'Quantidade de ' + item.cake.name}>
                                <button
                                  type="button"
                                  onClick={() => onUpdateQuantity(item.cake.id, item.quantity - 1)}
                                  disabled={item.quantity <= 1 || item.status === 'expired' || reservationBusy || isLoading}
                                  aria-label={'Diminuir quantidade de ' + item.cake.name}
                                  className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg text-slate-700 disabled:opacity-40"
                                >
                                  <Minus className="mx-auto h-3.5 w-3.5" />
                                </button>
                                <span className="min-w-5 text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                                <button
                                  type="button"
                                  onClick={() => { onUpdateQuantity(item.cake.id, item.quantity + 1); playBellClick(); }}
                                  disabled={item.quantity >= item.cake.stock_quantity || item.status === 'expired' || reservationBusy || isLoading}
                                  aria-label={'Aumentar quantidade de ' + item.cake.name}
                                  className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg text-slate-700 disabled:opacity-40"
                                >
                                  <Plus className="mx-auto h-3.5 w-3.5" />
                                </button>
                              </div>
                              <span className="text-[11px] text-slate-600">{item.quantity}x • R$ {money(item.cake.price)}</span>
                              <button
                                type="button"
                                onClick={() => onRemoveItem(item.cake.id)}
                                disabled={reservationBusy || isLoading}
                                aria-label={'Remover ' + item.cake.name + ' do carrinho'}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:text-red-500 transition-colors disabled:opacity-40"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                            {item.expires_at && (
                              <p className={'mt-1 text-[11px] leading-tight tabular-nums font-semibold ' + (item.status === 'expired' ? 'text-red-700' : 'text-amber-800')}>
                                {item.status === 'expired' ? 'Expirou • não será comprado' : 'Reservado por ' + reservationClock(item.expires_at, reservationNow)}
                              </p>
                            )}
                            {item.status === 'expired' && onRenewItem && (
                              <button type="button" disabled={reservationBusy || isLoading} onClick={() => onRenewItem(item)} className="mt-1 text-[11px] font-semibold text-pink-700 underline disabled:opacity-40">Reservar novamente</button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {retryUncertain && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                      {errorMessage && <p role="alert" className="mb-1">{errorMessage}</p>}
                      <p>A resposta do pedido não foi confirmada. Verifique antes de iniciar outra compra.</p>
                      <button type="submit" formNoValidate disabled={isLoading || reservationBusy} className="mt-1 min-h-9 font-semibold underline">{isLoading ? 'Verificando...' : 'Verificar confirmação do pedido'}</button>
                    </div>
                  )}
                  {cart.some(item => item.status === 'expired') && <p className="text-xs text-red-700">Itens riscados foram liberados para a loja e não entram no total. Você pode concluir com os demais.</p>}
                  {cart.length > 0 && <p className="text-[11px] leading-snug text-slate-500">Cada produto fica reservado por 5 minutos. Alterar a quantidade não reinicia o prazo.</p>}
                </section>
              )}

              {checkoutStep === 2 && activeCart.length > 0 && (
                <section className="space-y-2.5 sm:space-y-3" aria-label="Forma de pagamento">
                  <button type="button" onClick={() => changeStep(1)} disabled={isLoading} className="flex min-h-8 items-center gap-1.5 text-xs font-semibold text-pink-700 disabled:opacity-50">
                    <ArrowLeft className="h-4 w-4" />
                    Voltar para a sacola
                  </button>
                  <h3 className="text-base sm:text-lg font-serif font-bold text-pink-800">Forma de pagamento</h3>
                  {cart.some(item => item.status === 'expired') && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">Uma reserva expirou. O total inclui apenas os itens ainda reservados.</p>}
                  <div className="space-y-2.5" role="radiogroup" aria-label="Forma de pagamento">
                    <label className={'flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 sm:p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-400 ' + (paymentMethod === 'pix' ? 'border-emerald-500 bg-emerald-50' : 'border-violet-100 bg-white hover:border-emerald-200')}>
                      <input type="radio" name="checkout-payment" value="pix" checked={paymentMethod === 'pix'} onChange={() => setPaymentMethod('pix')} className="sr-only" />
                      <span className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ' + (paymentMethod === 'pix' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600')}>
                        <QrCode className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-slate-900">PIX</span>
                        <span className="block text-xs leading-snug text-slate-600">Pague na hora com PIX Copia e Cola ao finalizar</span>
                      </span>
                      <span className={'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ' + (paymentMethod === 'pix' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white')}>
                        {paymentMethod === 'pix' && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </label>
                    <label className={'flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 sm:p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-pink-400 ' + (paymentMethod === 'credito' ? 'border-pink-500 bg-pink-50' : 'border-violet-100 bg-white hover:border-pink-200')}>
                      <input type="radio" name="checkout-payment" value="credito" checked={paymentMethod === 'credito'} onChange={() => setPaymentMethod('credito')} className="sr-only" />
                      <span className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ' + (paymentMethod === 'credito' ? 'bg-pink-100 text-pink-700' : 'bg-slate-100 text-slate-600')}>
                        <CreditCard className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-slate-900">Débito/crédito por aproximação</span>
                        <span className="block text-xs leading-snug text-slate-600">Por aproximação, no ato da entrega</span>
                      </span>
                      <span className={'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ' + (paymentMethod === 'credito' ? 'border-pink-600 bg-pink-600 text-white' : 'border-slate-300 bg-white')}>
                        {paymentMethod === 'credito' && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-violet-50 px-3 py-2 text-sm">
                    <span className="text-slate-600">Total do pedido</span>
                    <span className="font-serif text-base font-bold tabular-nums text-pink-700">R$ {money(totalAmount)}</span>
                  </div>
                  {errorMessage && <div role="alert" className="p-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{errorMessage}</div>}
                </section>
              )}

              {checkoutStep === 3 && activeCart.length > 0 && (
                <section className="space-y-2.5 sm:space-y-3" aria-label="Dados de entrega">
                  <button type="button" onClick={() => changeStep(2)} disabled={isLoading} className="flex min-h-8 items-center gap-1.5 text-xs font-semibold text-pink-700 disabled:opacity-50">
                    <ArrowLeft className="h-4 w-4" />
                    Voltar para pagamento
                  </button>
                  <p className="truncate whitespace-nowrap rounded-xl border border-violet-100 bg-violet-50 px-3 py-2 text-xs sm:text-sm font-semibold text-violet-800">
                    {activeCart.length} {activeCart.length === 1 ? 'sabor' : 'sabores'} • {paymentMethod === 'pix' ? 'PIX' : 'Débito/crédito por aproximação'} • R$ {money(totalAmount)}
                  </p>
                  {cart.some(item => item.status === 'expired') && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">Uma reserva expirou. O total inclui apenas os itens ainda reservados.</p>}
                  {errorMessage && (
                    <div role="alert" className="p-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{errorMessage}</div>
                  )}

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="checkout-name" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <User className="h-3 w-3 text-pink-600" />
                        <span>Seu Nome *</span>
                      </label>
                      <input id="checkout-name" type="text" autoComplete="name" required maxLength={80}
                        value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Ex: Maria Oliveira"
                        className="block h-10 sm:h-11 w-full min-w-0 px-3 py-2 rounded-xl bg-violet-50/60 border border-violet-200 text-slate-900 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-100" />
                    </div>
                    <div>
                      <label htmlFor="checkout-phone" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <Phone className="h-3 w-3 text-pink-600" />
                        <span>WhatsApp *</span>
                      </label>
                      <input id="checkout-phone" type="tel" inputMode="tel" autoComplete="tel-national" required maxLength={25}
                        value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="(27) 99999-9999"
                        className="block h-10 sm:h-11 w-full min-w-0 px-3 py-2 rounded-xl bg-violet-50/60 border border-violet-200 text-slate-900 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-100" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="checkout-block" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <MapPin className="h-3 w-3 text-pink-600" />
                        <span>Bloco *</span>
                      </label>
                      <select id="checkout-block" required value={deliveryBlock} onChange={e => setDeliveryBlock(e.target.value)} aria-label="Bloco"
                        className="block h-10 sm:h-11 w-full min-w-0 px-3 py-2 rounded-xl bg-violet-50/60 border border-violet-200 text-slate-900 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-100">
                        <option value="">Bloco</option>
                        {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(block => (
                          <option key={block} value={block}>Bloco {block}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="checkout-apartment" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <MapPin className="h-3 w-3 text-pink-600" />
                        <span>Apartamento *</span>
                      </label>
                      <input id="checkout-apartment" type="text" required maxLength={30} value={deliveryApartment}
                        onChange={e => setDeliveryApartment(e.target.value)} placeholder="APT" aria-label="Apartamento"
                        className="block h-10 sm:h-11 w-full min-w-0 px-3 py-2 rounded-xl bg-violet-50/60 border border-violet-200 text-slate-900 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-100" />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="checkout-notes" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                      <FileText className="h-3 w-3 text-pink-600" />
                      <span>Observações (opcional)</span>
                    </label>
                    <textarea id="checkout-notes" rows={2} maxLength={250} value={notes}
                      onChange={e => setNotes(e.target.value)} placeholder="Recado ou orientação para entrega"
                      className="block h-[3.5rem] w-full resize-none rounded-xl border border-violet-200 bg-white px-3 py-1.5 text-base sm:text-sm leading-tight focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-100" />
                  </div>
                </section>
              )}
            </form>
          )}
        </div>
        {!submittedOrder && cart.length > 0 && (
          <div className="shrink-0 space-y-1.5 border-t border-violet-100 bg-white px-3.5 pt-2 pb-[max(.625rem,env(safe-area-inset-bottom))] sm:px-5 sm:pt-3">
            {checkoutStep === 1 && (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-slate-600">Total do pedido ({activeCart.length} {activeCart.length === 1 ? 'sabor' : 'sabores'})</span>
                <span className="text-lg font-serif font-bold tabular-nums text-pink-700">R$ {money(totalAmount)}</span>
              </div>
            )}
            {checkoutStep !== 3 ? (
              <button key="checkout-next" type="button"
                onClick={() => changeStep(checkoutStep === 1 ? 2 : 3)}
                disabled={isLoading || reservationBusy || activeCart.length === 0}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-pink-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-pink-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 focus-visible:ring-offset-2 disabled:opacity-50">
                {checkoutStep === 1 ? 'Continuar para pagamento →' : 'Continuar para entrega →'}
              </button>
            ) : (
              <>
                <button key="checkout-submit" type="submit" form="checkout-order-form" id="btn-confirm-order-submit" data-sound="custom" disabled={isLoading || reservationBusy || activeCart.length === 0}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-pink-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-pink-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 focus-visible:ring-offset-2 disabled:opacity-50">
                  <Send className="h-4 w-4" />
                  {isLoading ? 'Confirmando reserva...' : 'Confirmar reserva | R$ ' + money(totalAmount)}
                </button>
                <p className="flex items-center justify-center gap-1 text-center text-[11px] leading-tight text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Seus dados são usados apenas para confirmar e entregar este pedido.</span>
                </p>
              </>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
};
