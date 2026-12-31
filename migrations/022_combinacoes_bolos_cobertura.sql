-- Persistencia de combinacoes de bolo + cobertura e disponibilidade compartilhada.
BEGIN;

ALTER TABLE vendas_de_bolo.bolos
  ADD COLUMN IF NOT EXISTS bolo_base_id integer REFERENCES vendas_de_bolo.bolos(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS cobertura_id integer REFERENCES vendas_de_bolo.bolos(id) ON DELETE CASCADE;
ALTER TABLE vendas_de_bolo.bolos DROP CONSTRAINT IF EXISTS bolos_categoria_check;
ALTER TABLE vendas_de_bolo.bolos ADD CONSTRAINT bolos_categoria_check
  CHECK (categoria IN ('comum', 'com_cobertura', 'sobremesas', 'coberturas', 'bolos_cobertura'));
ALTER TABLE vendas_de_bolo.bolos DROP CONSTRAINT IF EXISTS bolos_combinacao_refs_check;
ALTER TABLE vendas_de_bolo.bolos ADD CONSTRAINT bolos_combinacao_refs_check CHECK (
  (categoria = 'bolos_cobertura' AND bolo_base_id IS NOT NULL AND cobertura_id IS NOT NULL)
  OR (categoria <> 'bolos_cobertura' AND bolo_base_id IS NULL AND cobertura_id IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bolos_combinacao_unica
  ON vendas_de_bolo.bolos(bolo_base_id, cobertura_id) WHERE categoria = 'bolos_cobertura';

CREATE OR REPLACE FUNCTION vendas_de_bolo.cake_json(c vendas_de_bolo.bolos)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', c.id, 'name', c.nome, 'ingredients', c.ingredientes,
    'category', c.categoria, 'price', c.preco, 'stock_quantity', c.quantidade_disponivel,
    'image_url', CASE WHEN c.imagem_dados IS NOT NULL
      THEN '/api/cakes/' || c.id || '/image?v=' || floor(extract(epoch FROM c.atualizado_em))::bigint
      ELSE c.imagem_url END,
    'is_active', c.ativo, 'created_at', c.criado_em, 'updated_at', c.atualizado_em,
    'base_cake_id', c.bolo_base_id, 'coverage_id', c.cobertura_id
  );
$$;

CREATE OR REPLACE FUNCTION vendas_de_bolo.cake_available(c vendas_de_bolo.bolos, own_hash text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql VOLATILE SET search_path = '' AS $$
  SELECT vendas_de_bolo.cake_json(c) || jsonb_build_object('stock_quantity',
    CASE
      WHEN c.categoria = 'bolos_cobertura' THEN greatest(0, least(
        c.quantidade_disponivel - COALESCE((SELECT sum(r.quantidade) FROM vendas_de_bolo.reservas_carrinho r
          WHERE r.bolo_id = c.id AND r.expira_em > clock_timestamp() AND (own_hash IS NULL OR r.token_hash <> own_hash)), 0),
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
$$;

DO $$ BEGIN
  IF to_regprocedure('vendas_de_bolo.vendas_backend_v21(text,jsonb)') IS NULL THEN
    ALTER FUNCTION public.vendas_backend(text, jsonb) SET SCHEMA vendas_de_bolo;
    ALTER FUNCTION vendas_de_bolo.vendas_backend(text, jsonb) RENAME TO vendas_backend_v21;
  END IF;
END $$;
REVOKE ALL ON FUNCTION vendas_de_bolo.vendas_backend_v21(text,jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.vendas_backend(p_operation text, p_data jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c vendas_de_bolo.bolos;
  base_item vendas_de_bolo.bolos;
  coverage_item vendas_de_bolo.bolos;
  result jsonb;
  affected integer;
  base_id integer;
  coverage_id integer;
BEGIN
  IF p_operation = 'cake_create' AND p_data->>'category' = 'bolos_cobertura' THEN
    BEGIN
      base_id := (p_data->>'base_cake_id')::integer;
      coverage_id := (p_data->>'coverage_id')::integer;
    EXCEPTION WHEN OTHERS THEN RETURN 'null'::jsonb;
    END;
    SELECT * INTO base_item FROM vendas_de_bolo.bolos WHERE id = base_id AND categoria = 'comum' AND ativo;
    SELECT * INTO coverage_item FROM vendas_de_bolo.bolos WHERE id = coverage_id AND categoria = 'coberturas' AND ativo;
    IF NOT FOUND OR base_item.id IS NULL OR coverage_item.id IS NULL THEN RETURN 'null'::jsonb; END IF;
    INSERT INTO vendas_de_bolo.bolos(nome, ingredientes, categoria, preco, quantidade_disponivel, imagem_url, ativo, imagem_dados, imagem_tipo, bolo_base_id, cobertura_id)
      VALUES (p_data->>'name', ARRAY(SELECT jsonb_array_elements_text(p_data->'ingredients')), 'bolos_cobertura',
        (p_data->>'price')::numeric, (p_data->>'stock_quantity')::integer, COALESCE(p_data->>'image_url', ''),
        COALESCE((p_data->>'is_active')::boolean, true), decode(p_data->'image'->>'hex', 'hex'), p_data->'image'->>'mimeType', base_id, coverage_id)
      RETURNING * INTO c;
    RETURN vendas_de_bolo.cake_json(c);
  END IF;
  IF p_operation = 'cake_update' THEN
    SELECT * INTO c FROM vendas_de_bolo.bolos WHERE id = (p_data->>'id')::integer FOR UPDATE;
    IF FOUND AND (c.categoria = 'bolos_cobertura' OR p_data->>'category' = 'bolos_cobertura') THEN
      IF COALESCE((p_data->>'stock_quantity')::integer, c.quantidade_disponivel) < COALESCE((
        SELECT sum(quantidade) FROM vendas_de_bolo.reservas_carrinho WHERE bolo_id = c.id AND expira_em > clock_timestamp()), 0) THEN
        RETURN jsonb_build_object('reservation_conflict', true, 'error', 'Há unidades reservadas. Aguarde a expiração antes de reduzir o estoque.');
      END IF;
      IF p_data->>'category' = 'bolos_cobertura' OR c.categoria = 'bolos_cobertura' THEN
        IF COALESCE(p_data->>'category', c.categoria) = 'bolos_cobertura' THEN
      BEGIN
        base_id := COALESCE(NULLIF(p_data->>'base_cake_id', '')::integer, c.bolo_base_id);
        coverage_id := COALESCE(NULLIF(p_data->>'coverage_id', '')::integer, c.cobertura_id);
      EXCEPTION WHEN OTHERS THEN RETURN 'null'::jsonb;
      END;
      SELECT * INTO base_item FROM vendas_de_bolo.bolos WHERE id = base_id AND categoria = 'comum' AND ativo;
      SELECT * INTO coverage_item FROM vendas_de_bolo.bolos WHERE id = coverage_id AND categoria = 'coberturas' AND ativo;
      IF base_item.id IS NULL OR coverage_item.id IS NULL THEN RETURN 'null'::jsonb; END IF;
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
        bolo_base_id = base_id, cobertura_id = coverage_id, atualizado_em = CURRENT_TIMESTAMP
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
          bolo_base_id = NULL, cobertura_id = NULL, atualizado_em = CURRENT_TIMESTAMP
          WHERE id = c.id RETURNING * INTO c;
      END IF;
      RETURN vendas_de_bolo.cake_json(c);
    END IF;
  END IF;
  IF p_operation = 'cake_delete' THEN
    DELETE FROM vendas_de_bolo.bolos WHERE id = (p_data->>'id')::integer;
    GET DIAGNOSTICS affected = ROW_COUNT;
    RETURN to_jsonb(affected > 0);
  END IF;
  result := vendas_de_bolo.vendas_backend_v21(p_operation, p_data);
  IF p_operation = 'health' THEN result := result || jsonb_build_object('version', 21); END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.vendas_backend(text,jsonb) FROM PUBLIC;
DO $$ DECLARE role_name text; BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.vendas_backend(text,jsonb) FROM %I', role_name);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.vendas_backend(text,jsonb) TO service_role;
  END IF;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
