-- Delicias da Ju - Funcoes transacionais consolidadas para PostgreSQL na VPS
-- Substitui a cadeia legada vendas_backend_base..v21 por uma unica funcao local_backend limpa.

DROP FUNCTION IF EXISTS vendas_de_bolo.vendas_backend_v21(text, jsonb);
DROP FUNCTION IF EXISTS vendas_de_bolo.vendas_backend_v17(text, jsonb);
DROP FUNCTION IF EXISTS vendas_de_bolo.vendas_backend_v16(text, jsonb);
DROP FUNCTION IF EXISTS vendas_de_bolo.vendas_backend_v15(text, jsonb);
DROP FUNCTION IF EXISTS vendas_de_bolo.vendas_backend_v14(text, jsonb);
DROP FUNCTION IF EXISTS vendas_de_bolo.vendas_backend_v13(text, jsonb);
DROP FUNCTION IF EXISTS vendas_de_bolo.vendas_backend_base(text, jsonb);

CREATE OR REPLACE FUNCTION vendas_de_bolo.cake_is_active(c vendas_de_bolo.bolos)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN c.categoria = 'bolos_cobertura' THEN
      COALESCE((SELECT b.ativo FROM vendas_de_bolo.bolos b WHERE b.id = c.bolo_base_id), false)
      AND COALESCE((SELECT k.ativo FROM vendas_de_bolo.bolos k WHERE k.id = c.cobertura_id), false)
    ELSE c.ativo
  END;
$function$;

CREATE OR REPLACE FUNCTION vendas_de_bolo.cake_json(c vendas_de_bolo.bolos)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', c.id,
    'name', c.nome,
    'ingredients', c.ingredientes,
    'category', c.categoria,
    'price', CASE WHEN c.categoria = 'bolos_cobertura' THEN
      COALESCE((SELECT b.preco FROM vendas_de_bolo.bolos b WHERE b.id = c.bolo_base_id), 0)
      + COALESCE((SELECT k.preco FROM vendas_de_bolo.bolos k WHERE k.id = c.cobertura_id), 0)
      ELSE c.preco END,
    'stock_quantity', CASE WHEN c.categoria = 'bolos_cobertura' THEN greatest(0, least(
      COALESCE((SELECT b.quantidade_disponivel FROM vendas_de_bolo.bolos b WHERE b.id = c.bolo_base_id), 0),
      COALESCE((SELECT k.quantidade_disponivel FROM vendas_de_bolo.bolos k WHERE k.id = c.cobertura_id), 0)
    )) ELSE c.quantidade_disponivel END,
    'image_url', CASE WHEN c.imagem_dados IS NOT NULL
      THEN '/api/cakes/' || c.id || '/image?v=' || floor(extract(epoch FROM c.atualizado_em))::bigint
      ELSE c.imagem_url END,
    'is_active', vendas_de_bolo.cake_is_active(c),
    'created_at', c.criado_em,
    'updated_at', c.atualizado_em,
    'base_cake_id', c.bolo_base_id,
    'coverage_id', c.cobertura_id,
    'promo_tag', CASE WHEN c.categoria = 'bolos_cobertura' THEN c.tag_promocional ELSE '' END
  );
$function$;

CREATE OR REPLACE FUNCTION vendas_de_bolo.order_json(o vendas_de_bolo.pedidos)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', o.id,
    'order_code', o.codigo,
    'customer_name', o.nome_cliente,
    'customer_phone', o.whatsapp_cliente,
    'delivery_block', o.bloco,
    'delivery_apartment', o.apartamento,
    'notes', o.observacoes,
    'payment_method', o.forma_pagamento,
    'total_amount', o.valor_total,
    'status', o.status,
    'created_at', o.criado_em,
    'updated_at', o.atualizado_em,
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', i.id,
        'order_id', i.pedido_id,
        'cake_id', i.bolo_id,
        'cake_name', i.nome_bolo,
        'quantity', i.quantidade,
        'unit_price', i.preco_unitario,
        'subtotal', i.subtotal
      ) ORDER BY i.id)
      FROM vendas_de_bolo.itens_pedido i
      WHERE i.pedido_id = o.id
    ), '[]'::jsonb)
  );
$function$;

CREATE OR REPLACE FUNCTION vendas_de_bolo.cake_available(c vendas_de_bolo.bolos, own_hash text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE sql
SET search_path TO ''
AS $function$
  SELECT vendas_de_bolo.cake_json(c) || jsonb_build_object('stock_quantity',
    CASE
      WHEN c.categoria = 'bolos_cobertura' THEN greatest(0, least(
        COALESCE((SELECT b.quantidade_disponivel - COALESCE((SELECT sum(r.quantidade) FROM vendas_de_bolo.reservas_carrinho r
          WHERE r.expira_em > clock_timestamp() AND (own_hash IS NULL OR r.token_hash <> own_hash)
            AND (r.bolo_id = b.id OR r.bolo_id IN (SELECT x.id FROM vendas_de_bolo.bolos x WHERE x.categoria = 'bolos_cobertura' AND x.bolo_base_id = b.id))), 0)
          FROM vendas_de_bolo.bolos b WHERE b.id = c.bolo_base_id AND b.ativo), 0),
        COALESCE((SELECT k.quantidade_disponivel - COALESCE((SELECT sum(r.quantidade) FROM vendas_de_bolo.reservas_carrinho r
          WHERE r.expira_em > clock_timestamp() AND (own_hash IS NULL OR r.token_hash <> own_hash)
            AND (r.bolo_id = k.id OR r.bolo_id IN (SELECT x.id FROM vendas_de_bolo.bolos x WHERE x.categoria = 'bolos_cobertura' AND x.cobertura_id = k.id))), 0)
          FROM vendas_de_bolo.bolos k WHERE k.id = c.cobertura_id AND k.ativo), 0)
      ))
      WHEN c.categoria = 'comum' THEN greatest(0, c.quantidade_disponivel - COALESCE((SELECT sum(r.quantidade) FROM vendas_de_bolo.reservas_carrinho r
        WHERE r.expira_em > clock_timestamp() AND (own_hash IS NULL OR r.token_hash <> own_hash)
          AND (r.bolo_id = c.id OR r.bolo_id IN (SELECT x.id FROM vendas_de_bolo.bolos x WHERE x.categoria = 'bolos_cobertura' AND x.bolo_base_id = c.id))), 0))
      WHEN c.categoria = 'coberturas' THEN greatest(0, c.quantidade_disponivel - COALESCE((SELECT sum(r.quantidade) FROM vendas_de_bolo.reservas_carrinho r
        WHERE r.expira_em > clock_timestamp() AND (own_hash IS NULL OR r.token_hash <> own_hash)
          AND (r.bolo_id = c.id OR r.bolo_id IN (SELECT x.id FROM vendas_de_bolo.bolos x WHERE x.categoria = 'bolos_cobertura' AND x.cobertura_id = c.id))), 0))
      ELSE greatest(0, c.quantidade_disponivel - COALESCE((SELECT sum(r.quantidade) FROM vendas_de_bolo.reservas_carrinho r
        WHERE r.bolo_id = c.id AND r.expira_em > clock_timestamp() AND (own_hash IS NULL OR r.token_hash <> own_hash)), 0))
    END)
$function$;

CREATE OR REPLACE FUNCTION vendas_de_bolo.cart_snapshot(p_hash text)
RETURNS jsonb
LANGUAGE sql
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'version', COALESCE((SELECT versao FROM vendas_de_bolo.carrinhos_reserva WHERE token_hash = p_hash), 0),
    'server_time', clock_timestamp(),
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'cake', vendas_de_bolo.cake_available(b, p_hash),
        'quantity', r.quantidade,
        'expires_at', r.expira_em,
        'status', CASE WHEN r.expira_em > clock_timestamp() AND vendas_de_bolo.cake_is_active(b) THEN 'active' ELSE 'expired' END
      ) ORDER BY r.bolo_id)
      FROM vendas_de_bolo.reservas_carrinho r
      JOIN vendas_de_bolo.bolos b ON b.id = r.bolo_id
      WHERE r.token_hash = p_hash
    ), '[]'::jsonb)
  )
$function$;

CREATE OR REPLACE FUNCTION vendas_de_bolo.local_backend(p_operation text, p_data jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  previous_operation text := COALESCE(current_setting('vendas_de_bolo.audit_operation', true), '');
  previous_key text := COALESCE(current_setting('vendas_de_bolo.audit_idempotency_key', true), '');
  c vendas_de_bolo.bolos;
  base_item vendas_de_bolo.bolos;
  coverage_item vendas_de_bolo.bolos;
  existing vendas_de_bolo.pedidos;
  o vendas_de_bolo.pedidos;
  hold vendas_de_bolo.reservas_carrinho;
  store_row vendas_de_bolo.configuracao_loja;
  h text := COALESCE(p_data->>'token_hash', '');
  moment timestamptz;
  current_version integer;
  occupied integer;
  previous integer;
  next_stock integer;
  attempts integer;
  affected integer;
  base_id integer;
  coverage_id integer;
  order_id integer;
  amount numeric;
  total numeric := 0;
  code text;
  item jsonb;
  entry jsonb;
  selected_items jsonb := '[]'::jsonb;
  agg record;
  result jsonb;
  admin_id integer;
  current_hash text;
  period text;
  start_date timestamptz;
  end_date timestamptz;
  current_year integer;
BEGIN
  PERFORM set_config('vendas_de_bolo.audit_operation', p_operation, true);
  PERFORM set_config('vendas_de_bolo.audit_idempotency_key', COALESCE(p_data->>'idempotency_key', ''), true);

  IF p_operation = 'health' THEN
    PERFORM 1 FROM vendas_de_bolo.configuracao_loja LIMIT 1;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN jsonb_build_object('ok', true, 'version', 22);
  END IF;

  IF p_operation = 'store_get' THEN
    SELECT * INTO store_row FROM vendas_de_bolo.configuracao_loja WHERE id = TRUE;
    result := jsonb_build_object('is_open', COALESCE(store_row.aberta, true), 'updated_at', COALESCE(store_row.atualizado_em, CURRENT_TIMESTAMP));
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'store_set' THEN
    INSERT INTO vendas_de_bolo.configuracao_loja (id, aberta, atualizado_em)
      VALUES (TRUE, COALESCE((p_data->>'is_open')::boolean, true), CURRENT_TIMESTAMP)
      ON CONFLICT (id) DO UPDATE SET aberta = excluded.aberta, atualizado_em = CURRENT_TIMESTAMP
      RETURNING * INTO store_row;
    IF NOT store_row.aberta THEN
      UPDATE vendas_de_bolo.reservas_carrinho SET expira_em = clock_timestamp() WHERE expira_em > clock_timestamp();
    END IF;
    result := jsonb_build_object('is_open', store_row.aberta, 'updated_at', store_row.atualizado_em);
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'cakes' THEN
    IF COALESCE((p_data->>'onlyActive')::boolean, false) THEN
      SELECT * INTO store_row FROM vendas_de_bolo.configuracao_loja WHERE id = TRUE;
      IF FOUND AND NOT store_row.aberta THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN '[]'::jsonb;
      END IF;
      SELECT COALESCE(jsonb_agg(vendas_de_bolo.cake_available(b, NULL) ORDER BY b.id ASC), '[]'::jsonb)
        INTO result FROM vendas_de_bolo.bolos b WHERE vendas_de_bolo.cake_is_active(b);
    ELSE
      SELECT COALESCE(jsonb_agg(vendas_de_bolo.cake_json(b) ORDER BY b.id ASC), '[]'::jsonb)
        INTO result FROM vendas_de_bolo.bolos b;
    END IF;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'cake' THEN
    IF COALESCE((p_data->>'onlyActive')::boolean, false) THEN
      SELECT * INTO store_row FROM vendas_de_bolo.configuracao_loja WHERE id = TRUE;
      IF FOUND AND NOT store_row.aberta THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN 'null'::jsonb;
      END IF;
      SELECT b.* INTO c FROM vendas_de_bolo.bolos b WHERE b.id = (p_data->>'id')::integer AND vendas_de_bolo.cake_is_active(b);
      result := CASE WHEN FOUND THEN vendas_de_bolo.cake_available(c, NULL) ELSE 'null'::jsonb END;
    ELSE
      SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = (p_data->>'id')::integer;
      result := CASE WHEN FOUND THEN vendas_de_bolo.cake_json(c) ELSE 'null'::jsonb END;
    END IF;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'cake_update' THEN
    SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = (p_data->>'id')::integer FOR UPDATE;
    IF NOT FOUND THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN 'null'::jsonb;
    END IF;
    IF c.categoria <> 'bolos_cobertura' AND COALESCE((p_data->>'stock_quantity')::integer, c.quantidade_disponivel) < COALESCE((
      SELECT sum(r.quantidade)
      FROM vendas_de_bolo.reservas_carrinho r
      JOIN vendas_de_bolo.bolos b ON b.id = r.bolo_id
      WHERE r.expira_em > clock_timestamp()
        AND (r.bolo_id = c.id OR (b.categoria = 'bolos_cobertura' AND (b.bolo_base_id = c.id OR b.cobertura_id = c.id)))
    ), 0) THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN jsonb_build_object('reservation_conflict', true, 'error', 'Há unidades reservadas. Aguarde a expiração antes de reduzir o estoque.');
    END IF;
    IF COALESCE(p_data->>'category', c.categoria) = 'bolos_cobertura' THEN
      BEGIN
        base_id := COALESCE(NULLIF(p_data->>'base_cake_id', '')::integer, c.bolo_base_id);
        coverage_id := COALESCE(NULLIF(p_data->>'coverage_id', '')::integer, c.cobertura_id);
      EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN 'null'::jsonb;
      END;
      SELECT * INTO base_item FROM vendas_de_bolo.bolos WHERE id = base_id AND categoria = 'comum';
      SELECT * INTO coverage_item FROM vendas_de_bolo.bolos WHERE id = coverage_id AND categoria = 'coberturas';
      IF base_item.id IS NULL OR coverage_item.id IS NULL THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN 'null'::jsonb;
      END IF;
      UPDATE vendas_de_bolo.bolos SET
        nome = COALESCE(p_data->>'name', nome),
        ingredientes = CASE WHEN p_data ? 'ingredients' THEN ARRAY(SELECT jsonb_array_elements_text(p_data->'ingredients')) ELSE ingredientes END,
        categoria = COALESCE(p_data->>'category', categoria),
        preco = 0,
        quantidade_disponivel = 0,
        imagem_url = COALESCE(p_data->>'image_url', imagem_url),
        ativo = true,
        imagem_dados = COALESCE(decode(p_data->'image'->>'hex', 'hex'), imagem_dados),
        imagem_tipo = COALESCE(p_data->'image'->>'mimeType', imagem_tipo),
        bolo_base_id = base_id,
        cobertura_id = coverage_id,
        tag_promocional = CASE WHEN p_data ? 'promo_tag' THEN btrim(COALESCE(p_data->>'promo_tag', '')) ELSE tag_promocional END,
        atualizado_em = CURRENT_TIMESTAMP
        WHERE id = c.id RETURNING * INTO c;
    ELSE
      UPDATE vendas_de_bolo.bolos SET
        nome = COALESCE(p_data->>'name', nome),
        ingredientes = CASE WHEN p_data ? 'ingredients' THEN ARRAY(SELECT jsonb_array_elements_text(p_data->'ingredients')) ELSE ingredientes END,
        categoria = COALESCE(p_data->>'category', categoria),
        preco = COALESCE((p_data->>'price')::numeric, preco),
        quantidade_disponivel = COALESCE((p_data->>'stock_quantity')::integer, quantidade_disponivel),
        imagem_url = COALESCE(p_data->>'image_url', imagem_url),
        ativo = COALESCE((p_data->>'is_active')::boolean, ativo),
        imagem_dados = COALESCE(decode(p_data->'image'->>'hex', 'hex'), imagem_dados),
        imagem_tipo = COALESCE(p_data->'image'->>'mimeType', imagem_tipo),
        bolo_base_id = NULL,
        cobertura_id = NULL,
        tag_promocional = '',
        atualizado_em = CURRENT_TIMESTAMP
        WHERE id = c.id RETURNING * INTO c;
    END IF;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN vendas_de_bolo.cake_json(c);
  END IF;

  IF p_operation = 'stock' THEN
    SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = (p_data->>'id')::integer FOR UPDATE;
    IF NOT FOUND THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN 'null'::jsonb;
    END IF;
    IF c.categoria = 'bolos_cobertura' THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN jsonb_build_object('combination_stock_locked', true, 'error', 'O estoque do bolo especial é calculado pelo bolo e pela cobertura.');
    END IF;
    previous := c.quantidade_disponivel;
    next_stock := greatest(0, floor((p_data->>'newStock')::numeric)::integer);
    IF next_stock < COALESCE((
      SELECT sum(r.quantidade)
      FROM vendas_de_bolo.reservas_carrinho r
      JOIN vendas_de_bolo.bolos b ON b.id = r.bolo_id
      WHERE r.expira_em > clock_timestamp()
        AND (r.bolo_id = c.id OR (b.categoria = 'bolos_cobertura' AND (b.bolo_base_id = c.id OR b.cobertura_id = c.id)))
    ), 0) THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN jsonb_build_object('reservation_conflict', true, 'error', 'Há unidades reservadas. Aguarde a expiração antes de reduzir o estoque.');
    END IF;
    UPDATE vendas_de_bolo.bolos SET quantidade_disponivel = next_stock, atualizado_em = CURRENT_TIMESTAMP
      WHERE id = c.id RETURNING * INTO c;
    INSERT INTO vendas_de_bolo.logs(bolo_id, tipo, descricao, quantidade_anterior, quantidade_nova)
      VALUES (c.id, p_data->>'reason', COALESCE(NULLIF(p_data->>'notes', ''), 'Estoque de ' || c.nome || ' atualizado'), previous, next_stock);
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN vendas_de_bolo.cake_json(c);
  END IF;

  IF p_operation = 'cart_get' THEN
    result := jsonb_build_object('success', true, 'cart', vendas_de_bolo.cart_snapshot(h));
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation IN ('cart_set', 'order_create') THEN
    SELECT * INTO store_row FROM vendas_de_bolo.configuracao_loja WHERE id = TRUE;
    IF p_operation = 'order_create' THEN
      IF COALESCE(p_data->>'idempotency_key', '') !~ '^[A-Za-z0-9_-]{16,128}$'
        OR COALESCE(p_data->>'request_hash', '') !~ '^[a-f0-9]{64}$'
        OR COALESCE(p_data->>'rate_key', '') !~ '^[a-f0-9]{64}$' THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN jsonb_build_object('order', NULL, 'success', false, 'statusCode', 400, 'error', 'Pedido inválido.');
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended(p_data->>'idempotency_key', 0));
      SELECT * INTO existing FROM vendas_de_bolo.pedidos WHERE idempotencia_chave = p_data->>'idempotency_key';
      IF FOUND THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        IF existing.idempotencia_hash IS DISTINCT FROM p_data->>'request_hash' THEN
          RETURN jsonb_build_object('order', NULL, 'success', false, 'statusCode', 409, 'error', 'Esta chave já foi usada para outro pedido.');
        END IF;
        RETURN jsonb_build_object('order', vendas_de_bolo.order_json(existing), 'success', true, 'replayed', true, 'cart', vendas_de_bolo.cart_snapshot(h));
      END IF;
    END IF;

    IF FOUND AND NOT store_row.aberta AND p_operation = 'cart_set' AND jsonb_array_length(COALESCE(p_data->'items', '[]'::jsonb)) > 0 THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN jsonb_build_object('success', false, 'statusCode', 409, 'error', 'A loja está fechada no momento.', 'cart', vendas_de_bolo.cart_snapshot(h));
    END IF;

    IF p_operation = 'order_create' AND store_row.id IS NOT NULL AND NOT store_row.aberta THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN jsonb_build_object('success', false, 'order', NULL, 'statusCode', 409, 'error', 'A loja está fechada no momento.', 'cart', vendas_de_bolo.cart_snapshot(h));
    END IF;

    INSERT INTO vendas_de_bolo.carrinhos_reserva(token_hash) VALUES (h) ON CONFLICT DO NOTHING;
    SELECT versao INTO current_version FROM vendas_de_bolo.carrinhos_reserva WHERE token_hash = h FOR UPDATE;
    IF current_version <> (p_data->>'expected_version')::integer THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN jsonb_build_object('success', false, 'order', NULL, 'statusCode', 409,
        'error', 'A sacola mudou em outra aba. Confira os itens e tente novamente.', 'cart', vendas_de_bolo.cart_snapshot(h));
    END IF;

    IF jsonb_typeof(p_data->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'items') > 100 THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN jsonb_build_object('success', false, 'statusCode', 400, 'error', 'Itens inválidos.', 'cart', vendas_de_bolo.cart_snapshot(h));
    END IF;

    FOR item IN SELECT value FROM jsonb_array_elements(p_data->'items') LOOP
      IF jsonb_typeof(item->'cake_id') IS DISTINCT FROM 'number' OR jsonb_typeof(item->'quantity') IS DISTINCT FROM 'number'
        OR COALESCE(item->>'cake_id', '') !~ '^[1-9][0-9]{0,9}$' OR COALESCE(item->>'quantity', '') !~ '^[1-9][0-9]{0,6}$'
        OR (item->>'cake_id')::numeric > 2147483647 OR (item->>'quantity')::numeric > 1000000 THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN jsonb_build_object('success', false, 'statusCode', 400, 'error', 'Itens inválidos.', 'cart', vendas_de_bolo.cart_snapshot(h));
      END IF;
    END LOOP;

    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_data->'items') i GROUP BY i->>'cake_id' HAVING count(*) > 1) THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN jsonb_build_object('success', false, 'statusCode', 400, 'error', 'Itens duplicados.', 'cart', vendas_de_bolo.cart_snapshot(h));
    END IF;

    PERFORM b.id FROM vendas_de_bolo.bolos b WHERE b.id IN (
      SELECT (i->>'cake_id')::integer FROM jsonb_array_elements(p_data->'items') i
      UNION SELECT bolo_id FROM vendas_de_bolo.reservas_carrinho WHERE token_hash = h
      UNION SELECT bolo_base_id FROM vendas_de_bolo.bolos WHERE bolo_base_id IS NOT NULL AND id IN (
        SELECT (i->>'cake_id')::integer FROM jsonb_array_elements(p_data->'items') i
        UNION SELECT bolo_id FROM vendas_de_bolo.reservas_carrinho WHERE token_hash = h)
      UNION SELECT cobertura_id FROM vendas_de_bolo.bolos WHERE cobertura_id IS NOT NULL AND id IN (
        SELECT (i->>'cake_id')::integer FROM jsonb_array_elements(p_data->'items') i
        UNION SELECT bolo_id FROM vendas_de_bolo.reservas_carrinho WHERE token_hash = h)
    ) ORDER BY b.id FOR UPDATE;

    moment := clock_timestamp();

    IF p_operation = 'order_create' THEN
      FOR item IN SELECT value FROM jsonb_array_elements(p_data->'items') LOOP
        SELECT * INTO hold FROM vendas_de_bolo.reservas_carrinho WHERE token_hash = h AND bolo_id = (item->>'cake_id')::integer;
        IF NOT FOUND THEN
          PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
          PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
          RETURN jsonb_build_object('success', false, 'order', NULL, 'statusCode', 409, 'error', 'Produto sem reserva. Adicione-o novamente à sacola.');
        END IF;
        SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = hold.bolo_id;
        IF hold.expira_em <= moment OR NOT FOUND OR NOT vendas_de_bolo.cake_is_active(c) THEN
          PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
          PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
          RETURN jsonb_build_object('success', false, 'order', NULL, 'statusCode', 409, 'error', 'Um dos itens da sacola não está mais disponível. Confira a sacola antes de confirmar.', 'cart', vendas_de_bolo.cart_snapshot(h));
        END IF;
        IF hold.quantidade <> (item->>'quantity')::integer THEN
          PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
          PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
          RETURN jsonb_build_object('success', false, 'order', NULL, 'statusCode', 409, 'error', 'Quantidade diferente da reserva. Atualize a sacola.');
        END IF;
        selected_items := selected_items || jsonb_build_array(item);
      END LOOP;

      IF jsonb_array_length(selected_items) = 0 THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN jsonb_build_object('success', false, 'order', NULL, 'statusCode', 409, 'error', 'As reservas expiraram. Adicione os produtos novamente para comprar.', 'cart', vendas_de_bolo.cart_snapshot(h));
      END IF;

      INSERT INTO vendas_de_bolo.tentativas_login(chave, tentativas) VALUES (p_data->>'rate_key', 0)
        ON CONFLICT (chave) DO NOTHING;
      SELECT CASE WHEN atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes' THEN 0 ELSE tentativas END
        INTO attempts
        FROM vendas_de_bolo.tentativas_login
        WHERE chave = p_data->>'rate_key'
        FOR UPDATE;
      IF attempts >= 60 THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN jsonb_build_object('order', NULL, 'success', false, 'statusCode', 429, 'error', 'Limite de pedidos atingido. Aguarde 15 minutos.');
      END IF;
      INSERT INTO vendas_de_bolo.tentativas_login(chave, tentativas) VALUES (h, 0)
        ON CONFLICT (chave) DO NOTHING;
      SELECT CASE WHEN atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes' THEN 0 ELSE tentativas END
        INTO previous
        FROM vendas_de_bolo.tentativas_login
        WHERE chave = h
        FOR UPDATE;
      IF previous >= 10 THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN jsonb_build_object('order', NULL, 'success', false, 'statusCode', 429, 'error', 'Limite de pedidos desta sacola atingido. Aguarde 15 minutos.');
      END IF;

      SELECT sum((vendas_de_bolo.cake_json(b)->>'price')::numeric * (i->>'quantity')::integer) INTO amount
        FROM jsonb_array_elements(selected_items) i
        JOIN vendas_de_bolo.bolos b ON b.id = (i->>'cake_id')::integer;
      IF amount > 99999999.99 THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN jsonb_build_object('order', NULL, 'success', false, 'statusCode', 400, 'error', 'O valor do pedido ultrapassa o limite permitido.');
      END IF;

      FOR agg IN SELECT (i->>'cake_id')::integer AS id, sum((i->>'quantity')::integer)::integer AS qty
        FROM jsonb_array_elements(selected_items) i GROUP BY 1 ORDER BY 1
      LOOP
        SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = agg.id;
        IF NOT FOUND OR NOT vendas_de_bolo.cake_is_active(c) THEN
          PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
          PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
          RETURN jsonb_build_object('order', NULL, 'success', false, 'error', 'Item indisponível.');
        END IF;
        total := total + round((vendas_de_bolo.cake_json(c)->>'price')::numeric * agg.qty, 2);
      END LOOP;

      FOR agg IN
        SELECT stock_id AS id, sum(qty)::integer AS qty FROM (
          SELECT CASE WHEN b.categoria = 'bolos_cobertura' THEN b.bolo_base_id ELSE b.id END AS stock_id,
                 (i->>'quantity')::integer AS qty
          FROM jsonb_array_elements(selected_items) i
          JOIN vendas_de_bolo.bolos b ON b.id = (i->>'cake_id')::integer
          UNION ALL
          SELECT b.cobertura_id, (i->>'quantity')::integer
          FROM jsonb_array_elements(selected_items) i
          JOIN vendas_de_bolo.bolos b ON b.id = (i->>'cake_id')::integer
          WHERE b.categoria = 'bolos_cobertura'
        ) demand
        GROUP BY stock_id
        ORDER BY stock_id
      LOOP
        SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = agg.id;
        IF NOT FOUND OR NOT c.ativo OR (vendas_de_bolo.cake_available(c, h)->>'stock_quantity')::integer < agg.qty THEN
          PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
          PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
          RETURN jsonb_build_object('order', NULL, 'success', false, 'statusCode', 409, 'error', format('Estoque insuficiente para "%s". Disponíveis: %s.', COALESCE(c.nome, 'item'), COALESCE((vendas_de_bolo.cake_available(c, h)->>'stock_quantity')::integer, 0)));
        END IF;
      END LOOP;

      code := left('DJU-' || upper(replace(gen_random_uuid()::text, '-', '')), 24);
      INSERT INTO vendas_de_bolo.pedidos
        (codigo, nome_cliente, whatsapp_cliente, bloco, apartamento, observacoes, valor_total, forma_pagamento, status, idempotencia_chave, idempotencia_hash)
        VALUES (code, p_data->>'customer_name', p_data->>'customer_phone', p_data->>'delivery_block',
          p_data->>'delivery_apartment', COALESCE(p_data->>'notes', ''), total, p_data->>'payment_method', 'pendente',
          p_data->>'idempotency_key', p_data->>'request_hash')
        RETURNING id INTO order_id;

      FOR agg IN SELECT (i->>'cake_id')::integer AS id, sum((i->>'quantity')::integer)::integer AS qty
        FROM jsonb_array_elements(selected_items) i GROUP BY 1 ORDER BY 1
      LOOP
        SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = agg.id;
        INSERT INTO vendas_de_bolo.itens_pedido(pedido_id, bolo_id, nome_bolo, quantidade, preco_unitario, subtotal)
          VALUES (order_id, c.id, c.nome, agg.qty, (vendas_de_bolo.cake_json(c)->>'price')::numeric, round((vendas_de_bolo.cake_json(c)->>'price')::numeric * agg.qty, 2));
      END LOOP;

      FOR agg IN
        SELECT stock_id AS id, sum(qty)::integer AS qty FROM (
          SELECT CASE WHEN b.categoria = 'bolos_cobertura' THEN b.bolo_base_id ELSE b.id END AS stock_id,
                 (i->>'quantity')::integer AS qty
          FROM jsonb_array_elements(selected_items) i
          JOIN vendas_de_bolo.bolos b ON b.id = (i->>'cake_id')::integer
          UNION ALL
          SELECT b.cobertura_id, (i->>'quantity')::integer
          FROM jsonb_array_elements(selected_items) i
          JOIN vendas_de_bolo.bolos b ON b.id = (i->>'cake_id')::integer
          WHERE b.categoria = 'bolos_cobertura'
        ) demand
        GROUP BY stock_id
        ORDER BY stock_id
      LOOP
        SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = agg.id FOR UPDATE;
        next_stock := c.quantidade_disponivel - agg.qty;
        UPDATE vendas_de_bolo.bolos SET quantidade_disponivel = next_stock, atualizado_em = CURRENT_TIMESTAMP WHERE id = agg.id;
        INSERT INTO vendas_de_bolo.logs(pedido_id, bolo_id, tipo, descricao, quantidade_anterior, quantidade_nova)
          VALUES (order_id, c.id, 'venda', format('Reserva %s: %sx %s', code, agg.qty, c.nome), c.quantidade_disponivel, next_stock);
      END LOOP;

      UPDATE vendas_de_bolo.tentativas_login SET
        tentativas = CASE WHEN atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes' THEN 1 ELSE tentativas + 1 END,
        atualizado_em = CASE WHEN atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes' THEN CURRENT_TIMESTAMP ELSE atualizado_em END
        WHERE chave = p_data->>'rate_key';
      UPDATE vendas_de_bolo.tentativas_login SET
        tentativas = CASE WHEN atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes' THEN 1 ELSE tentativas + 1 END,
        atualizado_em = CASE WHEN atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes' THEN CURRENT_TIMESTAMP ELSE atualizado_em END
        WHERE chave = h;

      DELETE FROM vendas_de_bolo.reservas_carrinho WHERE token_hash = h AND bolo_id IN (
        SELECT (i->>'cake_id')::integer FROM jsonb_array_elements(selected_items) i);
      UPDATE vendas_de_bolo.carrinhos_reserva SET versao = versao + 1, atualizado_em = clock_timestamp() WHERE token_hash = h;

      SELECT * INTO o FROM vendas_de_bolo.pedidos WHERE id = order_id;
      result := jsonb_build_object('order', vendas_de_bolo.order_json(o), 'success', true, 'cart', vendas_de_bolo.cart_snapshot(h));
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN result;
    END IF;

    -- cart_set
    FOR item IN SELECT value FROM jsonb_array_elements(p_data->'items') LOOP
      SELECT * INTO hold FROM vendas_de_bolo.reservas_carrinho WHERE token_hash = h AND bolo_id = (item->>'cake_id')::integer;
      IF FOUND AND hold.expira_em <= moment AND NOT COALESCE(p_data->'renew_ids', '[]'::jsonb) @> jsonb_build_array(hold.bolo_id) THEN CONTINUE; END IF;
      SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = (item->>'cake_id')::integer;
      IF NOT FOUND OR NOT vendas_de_bolo.cake_is_active(c) THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN jsonb_build_object('success', false, 'statusCode', 409, 'error', 'Produto indisponível.', 'cart', vendas_de_bolo.cart_snapshot(h));
      END IF;
      occupied := greatest(0, c.quantidade_disponivel - (vendas_de_bolo.cake_available(c, h)->>'stock_quantity')::integer);
      IF (vendas_de_bolo.cake_available(c, h)->>'stock_quantity')::integer < (item->>'quantity')::integer THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN jsonb_build_object('success', false, 'statusCode', 409, 'error', 'Estoque insuficiente para ' || c.nome || '. Disponível: ' || greatest(0, (vendas_de_bolo.cake_available(c, h)->>'stock_quantity')::integer) || '.', 'cart', vendas_de_bolo.cart_snapshot(h));
      END IF;
    END LOOP;

    IF EXISTS (
      SELECT 1
      FROM (
        SELECT stock_id, sum(qty)::integer AS qty FROM (
          SELECT CASE WHEN b.categoria = 'bolos_cobertura' THEN b.bolo_base_id ELSE b.id END AS stock_id,
                 (i->>'quantity')::integer AS qty
          FROM jsonb_array_elements(p_data->'items') i
          JOIN vendas_de_bolo.bolos b ON b.id = (i->>'cake_id')::integer
          WHERE NOT EXISTS (
            SELECT 1 FROM vendas_de_bolo.reservas_carrinho existing_hold
            WHERE existing_hold.token_hash = h AND existing_hold.bolo_id = b.id AND existing_hold.expira_em <= moment
              AND NOT COALESCE(p_data->'renew_ids', '[]'::jsonb) @> jsonb_build_array(existing_hold.bolo_id)
          )
          UNION ALL
          SELECT b.cobertura_id, (i->>'quantity')::integer
          FROM jsonb_array_elements(p_data->'items') i
          JOIN vendas_de_bolo.bolos b ON b.id = (i->>'cake_id')::integer
          WHERE b.categoria = 'bolos_cobertura'
            AND NOT EXISTS (
              SELECT 1 FROM vendas_de_bolo.reservas_carrinho existing_hold
              WHERE existing_hold.token_hash = h AND existing_hold.bolo_id = b.id AND existing_hold.expira_em <= moment
                AND NOT COALESCE(p_data->'renew_ids', '[]'::jsonb) @> jsonb_build_array(existing_hold.bolo_id)
            )
        ) parts
        GROUP BY stock_id
      ) demand
      JOIN vendas_de_bolo.bolos stock ON stock.id = demand.stock_id
      WHERE demand.qty > (vendas_de_bolo.cake_available(stock, h)->>'stock_quantity')::integer
    ) THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN jsonb_build_object('success', false, 'statusCode', 409, 'error', 'Estoque insuficiente para a combinação de bolo e cobertura.', 'cart', vendas_de_bolo.cart_snapshot(h));
    END IF;

    DELETE FROM vendas_de_bolo.reservas_carrinho WHERE token_hash = h AND bolo_id NOT IN
      (SELECT (i->>'cake_id')::integer FROM jsonb_array_elements(p_data->'items') i);

    FOR item IN SELECT value FROM jsonb_array_elements(p_data->'items') LOOP
      SELECT * INTO hold FROM vendas_de_bolo.reservas_carrinho WHERE token_hash = h AND bolo_id = (item->>'cake_id')::integer;
      IF FOUND AND hold.expira_em <= moment AND NOT COALESCE(p_data->'renew_ids', '[]'::jsonb) @> jsonb_build_array(hold.bolo_id) THEN CONTINUE; END IF;
      INSERT INTO vendas_de_bolo.reservas_carrinho AS r(token_hash, bolo_id, quantidade, expira_em)
        VALUES (h, (item->>'cake_id')::integer, (item->>'quantity')::integer, moment + INTERVAL '5 minutes')
        ON CONFLICT (token_hash, bolo_id) DO UPDATE SET
          quantidade = excluded.quantidade,
          expira_em = CASE WHEN r.expira_em > moment THEN r.expira_em ELSE excluded.expira_em END;
    END LOOP;

    UPDATE vendas_de_bolo.carrinhos_reserva SET versao = versao + 1, atualizado_em = moment WHERE token_hash = h;
    result := jsonb_build_object('success', true, 'cart', vendas_de_bolo.cart_snapshot(h));
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;


  IF p_operation = 'session_create' THEN
    SELECT id INTO admin_id FROM vendas_de_bolo.usuarios
      WHERE lower(nome_usuario) = lower(p_data->>'username') AND ativo
        AND senha_hash = p_data->>'credential_hash' FOR UPDATE;
    IF admin_id IS NULL THEN
      result := 'false'::jsonb;
    ELSE
      IF (p_data->>'ttl_seconds')::integer NOT BETWEEN 1 AND 28800 THEN
        RAISE EXCEPTION 'Invalid session lifetime';
      END IF;
      DELETE FROM vendas_de_bolo.sessoes_admin WHERE expira_em <= CURRENT_TIMESTAMP;
      INSERT INTO vendas_de_bolo.sessoes_admin(token_hash, usuario_id, expira_em)
        VALUES (p_data->>'token_hash', admin_id,
          CURRENT_TIMESTAMP + make_interval(secs => (p_data->>'ttl_seconds')::integer));
      result := 'true'::jsonb;
    END IF;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'session_valid' THEN
    result := to_jsonb(EXISTS (
      SELECT 1 FROM vendas_de_bolo.sessoes_admin s
      JOIN vendas_de_bolo.usuarios u ON u.id = s.usuario_id
      WHERE s.token_hash = p_data->>'token_hash' AND s.expira_em > CURRENT_TIMESTAMP
        AND u.ativo AND lower(u.nome_usuario) = lower(p_data->>'username')
    ));
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'session_revoke' THEN
    DELETE FROM vendas_de_bolo.sessoes_admin WHERE token_hash = p_data->>'token_hash';
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN 'true'::jsonb;
  END IF;

  IF p_operation = 'admin_password_change_required' THEN
    result := to_jsonb(COALESCE((
      SELECT troca_senha_obrigatoria FROM vendas_de_bolo.usuarios
      WHERE lower(nome_usuario) = lower(p_data->>'username') AND ativo
      LIMIT 1
    ), false));
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'password_change' THEN
    SELECT id, senha_hash INTO admin_id, current_hash FROM vendas_de_bolo.usuarios
      WHERE lower(nome_usuario) = lower(p_data->>'username') AND ativo FOR UPDATE;
    IF admin_id IS NULL OR current_hash IS DISTINCT FROM (p_data->>'credential_hash') THEN
      result := 'false'::jsonb;
    ELSE
      PERFORM 1 FROM vendas_de_bolo.sessoes_admin
        WHERE usuario_id = admin_id AND token_hash = p_data->>'token_hash'
          AND expira_em > clock_timestamp() FOR UPDATE;
      IF NOT FOUND THEN
        result := 'false'::jsonb;
      ELSE
        IF NOT coalesce((p_data->>'new_hash') ~ '^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$', false)
          OR p_data->>'new_hash' = current_hash THEN
          RAISE EXCEPTION 'Invalid credential hash';
        END IF;
        UPDATE vendas_de_bolo.usuarios
          SET senha_hash = p_data->>'new_hash', troca_senha_obrigatoria = false,
              atualizado_em = CURRENT_TIMESTAMP
          WHERE id = admin_id;
        result := 'true'::jsonb;
      END IF;
    END IF;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'ensure_admin' THEN
    INSERT INTO vendas_de_bolo.usuarios(nome_usuario, senha_hash)
      VALUES (p_data->>'username', p_data->>'hash') ON CONFLICT DO NOTHING;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN 'null'::jsonb;
  END IF;

  IF p_operation = 'admin_hash' THEN
    SELECT to_jsonb(senha_hash) INTO result FROM vendas_de_bolo.usuarios
      WHERE lower(nome_usuario) = lower(p_data->>'username') AND ativo LIMIT 1;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN COALESCE(result, 'null'::jsonb);
  END IF;

  IF p_operation = 'login_blocked' THEN
    SELECT to_jsonb(bloqueado_ate > CURRENT_TIMESTAMP) INTO result
      FROM vendas_de_bolo.tentativas_login WHERE chave = p_data->>'key';
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN COALESCE(result, 'false'::jsonb);
  END IF;

  IF p_operation = 'login_failure' THEN
    INSERT INTO vendas_de_bolo.tentativas_login AS t(chave, tentativas, bloqueado_ate)
      VALUES (p_data->>'key', 1, NULL)
      ON CONFLICT (chave) DO UPDATE SET
        tentativas = CASE WHEN t.atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes'
          THEN 1 ELSE t.tentativas + 1 END,
        bloqueado_ate = CASE WHEN (CASE WHEN t.atualizado_em < CURRENT_TIMESTAMP - INTERVAL '15 minutes'
          THEN 1 ELSE t.tentativas + 1 END) >= (p_data->>'maxAttempts')::integer
          THEN CURRENT_TIMESTAMP + INTERVAL '15 minutes' ELSE NULL END,
        atualizado_em = CURRENT_TIMESTAMP;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN 'null'::jsonb;
  END IF;

  IF p_operation = 'login_clear' THEN
    DELETE FROM vendas_de_bolo.tentativas_login WHERE chave = p_data->>'key';
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN 'null'::jsonb;
  END IF;

  IF p_operation = 'cake_image' THEN
    SELECT jsonb_build_object('hex', encode(imagem_dados, 'hex'), 'mimeType', imagem_tipo)
      INTO result FROM vendas_de_bolo.bolos WHERE id = (p_data->>'id')::integer AND imagem_dados IS NOT NULL;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN COALESCE(result, 'null'::jsonb);
  END IF;

  IF p_operation = 'cake_create' THEN
    IF p_data->>'category' = 'bolos_cobertura' THEN
      BEGIN
        base_id := (p_data->>'base_cake_id')::integer;
        coverage_id := (p_data->>'coverage_id')::integer;
      EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN 'null'::jsonb;
      END;
      SELECT * INTO base_item FROM vendas_de_bolo.bolos WHERE id = base_id AND categoria = 'comum';
      SELECT * INTO coverage_item FROM vendas_de_bolo.bolos WHERE id = coverage_id AND categoria = 'coberturas';
      IF NOT FOUND OR base_item.id IS NULL OR coverage_item.id IS NULL THEN
        PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
        PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
        RETURN 'null'::jsonb;
      END IF;
      INSERT INTO vendas_de_bolo.bolos(nome, ingredientes, categoria, preco, quantidade_disponivel, imagem_url, ativo, imagem_dados, imagem_tipo, bolo_base_id, cobertura_id, tag_promocional)
        VALUES (p_data->>'name', ARRAY(SELECT jsonb_array_elements_text(p_data->'ingredients')), 'bolos_cobertura',
          0, 0, COALESCE(p_data->>'image_url', ''),
          true, decode(p_data->'image'->>'hex', 'hex'), p_data->'image'->>'mimeType', base_id, coverage_id,
          btrim(COALESCE(p_data->>'promo_tag', '')))
        RETURNING * INTO c;
    ELSE
      INSERT INTO vendas_de_bolo.bolos
        (nome, ingredientes, categoria, preco, quantidade_disponivel, imagem_url, ativo, imagem_dados, imagem_tipo)
        VALUES (p_data->>'name', ARRAY(SELECT jsonb_array_elements_text(p_data->'ingredients')),
          p_data->>'category', (p_data->>'price')::numeric, (p_data->>'stock_quantity')::integer,
          COALESCE(p_data->>'image_url', ''), (p_data->>'is_active')::boolean,
          decode(p_data->'image'->>'hex', 'hex'), p_data->'image'->>'mimeType') RETURNING * INTO c;
    END IF;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN vendas_de_bolo.cake_json(c);
  END IF;

  IF p_operation = 'cake_delete' THEN
    DELETE FROM vendas_de_bolo.bolos WHERE id = (p_data->>'id')::integer;
    GET DIAGNOSTICS affected = ROW_COUNT;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN to_jsonb(affected > 0);
  END IF;

  IF p_operation = 'orders' THEN
    period := COALESCE(p_data->>'period', 'all');
    current_year := extract(year FROM CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo');
    IF period = 'today' THEN
      start_date := (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AT TIME ZONE 'America/Sao_Paulo';
      end_date := start_date + INTERVAL '1 day';
    ELSIF period ~ '^month-([1-9]|1[0-2])$' THEN
      start_date := make_date(current_year, substring(period FROM 7)::integer, 1) AT TIME ZONE 'America/Sao_Paulo';
      end_date := ((start_date AT TIME ZONE 'America/Sao_Paulo') + INTERVAL '1 month') AT TIME ZONE 'America/Sao_Paulo';
    END IF;
    SELECT COALESCE(jsonb_agg(vendas_de_bolo.order_json(p) ORDER BY p.criado_em DESC), '[]'::jsonb)
      INTO result FROM vendas_de_bolo.pedidos p
      WHERE (start_date IS NULL OR p.criado_em >= start_date) AND (end_date IS NULL OR p.criado_em < end_date);
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'order_delete' THEN
    SELECT * INTO o FROM vendas_de_bolo.pedidos WHERE id = (p_data->>'id')::integer FOR UPDATE;
    IF NOT FOUND THEN
      PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
      PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
      RETURN 'false'::jsonb;
    END IF;
    IF o.status <> 'cancelado' THEN

      FOR agg IN
        SELECT i.bolo_id AS id, i.quantidade AS qty
        FROM vendas_de_bolo.itens_pedido i
        WHERE i.pedido_id = o.id
      LOOP
        SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = agg.id;
        IF NOT FOUND THEN
          CONTINUE;
        END IF;
        IF c.categoria = 'bolos_cobertura' THEN
          UPDATE vendas_de_bolo.bolos
            SET quantidade_disponivel = quantidade_disponivel + agg.qty, atualizado_em = CURRENT_TIMESTAMP
            WHERE id = c.bolo_base_id;
          UPDATE vendas_de_bolo.bolos
            SET quantidade_disponivel = quantidade_disponivel + agg.qty, atualizado_em = CURRENT_TIMESTAMP
            WHERE id = c.cobertura_id;
        ELSE
          UPDATE vendas_de_bolo.bolos
            SET quantidade_disponivel = quantidade_disponivel + agg.qty, atualizado_em = CURRENT_TIMESTAMP
            WHERE id = c.id;
        END IF;
      END LOOP;
    END IF;
    DELETE FROM vendas_de_bolo.pedidos WHERE id = o.id;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN 'true'::jsonb;
  END IF;

  IF p_operation = 'order_status' THEN
    IF p_data->>'status' NOT IN ('pendente', 'confirmado', 'preparando', 'pronto', 'entregue', 'cancelado') THEN
      RAISE EXCEPTION 'Status invalido';
    END IF;
    SELECT * INTO o FROM vendas_de_bolo.pedidos WHERE id = (p_data->>'id')::integer FOR UPDATE;
    IF NOT FOUND THEN
      result := 'null'::jsonb;
    ELSIF o.status = 'cancelado' AND p_data->>'status' <> 'cancelado' THEN
      result := jsonb_build_object('status_conflict', true, 'statusCode', 409, 'error', 'Pedido cancelado não pode voltar a ficar ativo.');
    ELSE
      IF p_data->>'status' = 'cancelado' AND o.status <> 'cancelado' THEN

      FOR agg IN
        SELECT i.bolo_id AS id, i.quantidade AS qty
        FROM vendas_de_bolo.itens_pedido i
        WHERE i.pedido_id = o.id
      LOOP
        SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = agg.id;
        IF NOT FOUND THEN
          CONTINUE;
        END IF;
        IF c.categoria = 'bolos_cobertura' THEN
          UPDATE vendas_de_bolo.bolos
            SET quantidade_disponivel = quantidade_disponivel + agg.qty, atualizado_em = CURRENT_TIMESTAMP
            WHERE id = c.bolo_base_id;
          UPDATE vendas_de_bolo.bolos
            SET quantidade_disponivel = quantidade_disponivel + agg.qty, atualizado_em = CURRENT_TIMESTAMP
            WHERE id = c.cobertura_id;
        ELSE
          UPDATE vendas_de_bolo.bolos
            SET quantidade_disponivel = quantidade_disponivel + agg.qty, atualizado_em = CURRENT_TIMESTAMP
            WHERE id = c.id;
        END IF;
      END LOOP;
      END IF;
      UPDATE vendas_de_bolo.pedidos SET status = p_data->>'status', atualizado_em = CURRENT_TIMESTAMP
        WHERE id = o.id RETURNING * INTO o;
      result := vendas_de_bolo.order_json(o);
    END IF;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  IF p_operation = 'annual' THEN
    current_year := (p_data->>'year')::integer;
    SELECT jsonb_build_object('year', current_year,
      'months', (SELECT jsonb_agg(jsonb_build_object('month', m.month, 'total', COALESCE(s.total, 0), 'orders', COALESCE(s.orders, 0)) ORDER BY m.month)
        FROM generate_series(1, 12) m(month) LEFT JOIN (
          SELECT extract(month FROM p.criado_em)::integer AS month, sum(p.valor_total) AS total, count(*) AS orders
          FROM vendas_de_bolo.pedidos p WHERE p.criado_em >= make_date(current_year, 1, 1)
            AND p.criado_em < make_date(current_year + 1, 1, 1) GROUP BY 1
        ) s USING (month)),
      'topCakes', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM (
        SELECT i.nome_bolo AS cake_name, sum(i.quantidade)::integer AS quantity, sum(i.subtotal) AS total
          FROM vendas_de_bolo.itens_pedido i JOIN vendas_de_bolo.pedidos p ON p.id = i.pedido_id
          WHERE p.criado_em >= make_date(current_year, 1, 1) AND p.criado_em < make_date(current_year + 1, 1, 1)
          GROUP BY i.nome_bolo ORDER BY quantity DESC, total DESC LIMIT 10
      ) t), '[]'::jsonb)) INTO result;
    PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
    PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
    RETURN result;
  END IF;

  PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
  PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
  RAISE EXCEPTION 'Operação desconhecida: %', p_operation;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('vendas_de_bolo.audit_operation', previous_operation, true);
  PERFORM set_config('vendas_de_bolo.audit_idempotency_key', previous_key, true);
  RAISE;
END;
$function$;
