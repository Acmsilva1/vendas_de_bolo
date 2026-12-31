BEGIN;
DO $test$
DECLARE
  base_id integer;
  coverage_id integer;
  combo_id integer;
  res jsonb;
  h1 text := repeat('a', 64);
  h2 text := repeat('b', 64);
  h3 text := repeat('c', 64);
BEGIN
  UPDATE vendas_de_bolo.configuracao_loja SET aberta = true;
  base_id := (vendas_de_bolo.local_backend('cake_create', jsonb_build_object(
    'name','Teste bolo SQL','category','comum','ingredients','[]'::jsonb,'price',20,'stock_quantity',5,'is_active',true))->>'id')::integer;
  coverage_id := (vendas_de_bolo.local_backend('cake_create', jsonb_build_object(
    'name','Teste cobertura SQL','category','coberturas','ingredients','[]'::jsonb,'price',7,'stock_quantity',4,'is_active',true))->>'id')::integer;
  combo_id := (vendas_de_bolo.local_backend('cake_create', jsonb_build_object(
    'name','Teste especial SQL','category','bolos_cobertura','ingredients','[]'::jsonb,
    'base_cake_id',base_id,'coverage_id',coverage_id))->>'id')::integer;

  res := vendas_de_bolo.local_backend('cart_set', jsonb_build_object(
    'token_hash',h1,'expected_version',0,'items',jsonb_build_array(jsonb_build_object('cake_id',base_id,'quantity',1))));
  IF NOT COALESCE((res->>'success')::boolean,false) THEN RAISE EXCEPTION 'Falha no bolo normal: %',res; END IF;
  IF jsonb_array_length(res->'cart'->'items') <> 1 THEN RAISE EXCEPTION 'Bolo normal ausente: %',res; END IF;

  res := vendas_de_bolo.local_backend('cart_set', jsonb_build_object(
    'token_hash',h2,'expected_version',0,'items',jsonb_build_array(jsonb_build_object('cake_id',combo_id,'quantity',1))));
  IF NOT COALESCE((res->>'success')::boolean,false) THEN RAISE EXCEPTION 'Falha no bolo especial: %',res; END IF;
  IF (res->'cart'->'items'->0->'cake'->>'price')::numeric <> 27 THEN RAISE EXCEPTION 'Preço incorreto: %',res; END IF;

  res := vendas_de_bolo.local_backend('cart_set', jsonb_build_object(
    'token_hash',h1,'expected_version',1,'items',jsonb_build_array(
      jsonb_build_object('cake_id',base_id,'quantity',1),
      jsonb_build_object('cake_id',combo_id,'quantity',1))));
  IF NOT COALESCE((res->>'success')::boolean,false) OR jsonb_array_length(res->'cart'->'items') <> 2 THEN
    RAISE EXCEPTION 'Falha na sacola mista: %',res;
  END IF;

  res := vendas_de_bolo.local_backend('cart_set', jsonb_build_object(
    'token_hash',h3,'expected_version',0,'items',jsonb_build_array(jsonb_build_object('cake_id',combo_id,'quantity',4))));
  IF COALESCE((res->>'success')::boolean,false) THEN RAISE EXCEPTION 'Permitiu exceder estoque: %',res; END IF;

  UPDATE vendas_de_bolo.reservas_carrinho SET expira_em = clock_timestamp() - interval '1 minute'
    WHERE token_hash = h2 AND bolo_id = combo_id;
  res := vendas_de_bolo.local_backend('cart_set', jsonb_build_object(
    'token_hash',h2,'expected_version',1,'items',jsonb_build_array(jsonb_build_object('cake_id',combo_id,'quantity',1)),
    'renew_ids',jsonb_build_array(combo_id)));
  IF NOT COALESCE((res->>'success')::boolean,false) OR res->'cart'->'items'->0->>'status' <> 'active' THEN
    RAISE EXCEPTION 'Falha ao renovar reserva: %',res;
  END IF;

  res := vendas_de_bolo.local_backend('cake_update', jsonb_build_object('id',coverage_id,'price',8.5));
  SELECT value INTO res FROM jsonb_array_elements(vendas_de_bolo.local_backend('cakes','{"onlyActive":false}'::jsonb))
    WHERE (value->>'id')::integer = combo_id;
  IF (res->>'price')::numeric <> 28.5 THEN RAISE EXCEPTION 'Catálogo não atualizou preço: %',res; END IF;

  res := vendas_de_bolo.local_backend('order_create', jsonb_build_object(
    'token_hash',h1,'expected_version',2,
    'items',jsonb_build_array(jsonb_build_object('cake_id',base_id,'quantity',1),jsonb_build_object('cake_id',combo_id,'quantity',1)),
    'customer_name','Cliente teste','customer_phone','27999990000','delivery_block','A','delivery_apartment','1',
    'payment_method','credito','idempotency_key','sql-cart-test-00000001',
    'request_hash',repeat('d',64),'rate_key',repeat('e',64)));
  IF NOT COALESCE((res->>'success')::boolean,false) THEN RAISE EXCEPTION 'Falha no pedido: %',res; END IF;
  IF (res->'order'->>'total_amount')::numeric <> 48.5 THEN RAISE EXCEPTION 'Total incorreto: %',res; END IF;
  IF (SELECT quantidade_disponivel FROM vendas_de_bolo.bolos WHERE id=base_id) <> 3
    OR (SELECT quantidade_disponivel FROM vendas_de_bolo.bolos WHERE id=coverage_id) <> 3 THEN
    RAISE EXCEPTION 'Baixa de estoque incorreta';
  END IF;
  RAISE NOTICE 'SQL cart tests passed';
END;
$test$;
ROLLBACK;
