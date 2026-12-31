-- Delicias da Ju - Schema consolidado e idempotente para PostgreSQL na VPS
-- Seguro para rodar tanto em banco novo quanto sobre o banco delicias_ju ja existente.

CREATE SCHEMA IF NOT EXISTS vendas_de_bolo;

CREATE TABLE IF NOT EXISTS vendas_de_bolo.usuarios (
  id SERIAL PRIMARY KEY,
  nome_usuario VARCHAR(60) UNIQUE NOT NULL,
  senha_hash TEXT NOT NULL,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  troca_senha_obrigatoria BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE vendas_de_bolo.usuarios
  ADD COLUMN IF NOT EXISTS troca_senha_obrigatoria BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_admin_unico
  ON vendas_de_bolo.usuarios ((TRUE));

CREATE TABLE IF NOT EXISTS vendas_de_bolo.sessoes_admin (
  token_hash VARCHAR(64) PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES vendas_de_bolo.usuarios(id) ON DELETE CASCADE,
  criado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expira_em TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessoes_admin_usuario
  ON vendas_de_bolo.sessoes_admin (usuario_id);

CREATE INDEX IF NOT EXISTS idx_sessoes_admin_expira
  ON vendas_de_bolo.sessoes_admin (expira_em);

CREATE TABLE IF NOT EXISTS vendas_de_bolo.tentativas_login (
  chave VARCHAR(64) PRIMARY KEY,
  tentativas INTEGER NOT NULL DEFAULT 0,
  bloqueado_ate TIMESTAMP WITH TIME ZONE,
  atualizado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS vendas_de_bolo.configuracao_loja (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  aberta BOOLEAN NOT NULL DEFAULT TRUE,
  pix_chave_criptografada TEXT,
  pix_chave_hash VARCHAR(64),
  atualizado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE vendas_de_bolo.configuracao_loja
  ADD COLUMN IF NOT EXISTS pix_chave_criptografada TEXT;

ALTER TABLE vendas_de_bolo.configuracao_loja
  ADD COLUMN IF NOT EXISTS pix_chave_hash VARCHAR(64);

INSERT INTO vendas_de_bolo.configuracao_loja (id, aberta)
VALUES (TRUE, TRUE)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS vendas_de_bolo.bolos (
  id SERIAL PRIMARY KEY,
  nome VARCHAR(150) NOT NULL,
  ingredientes TEXT[] NOT NULL DEFAULT '{}',
  categoria VARCHAR(50) NOT NULL DEFAULT 'comum',
  preco NUMERIC(10, 2) NOT NULL CHECK (preco >= 0),
  quantidade_disponivel INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_disponivel >= 0),
  imagem_url TEXT NOT NULL DEFAULT '',
  imagem_dados BYTEA,
  imagem_tipo VARCHAR(30),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  bolo_base_id INTEGER REFERENCES vendas_de_bolo.bolos(id) ON DELETE CASCADE,
  cobertura_id INTEGER REFERENCES vendas_de_bolo.bolos(id) ON DELETE CASCADE,
  tag_promocional VARCHAR(40) NOT NULL DEFAULT '',
  criado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE vendas_de_bolo.bolos
  ADD COLUMN IF NOT EXISTS ingredientes TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE vendas_de_bolo.bolos
  ADD COLUMN IF NOT EXISTS imagem_dados BYTEA;
ALTER TABLE vendas_de_bolo.bolos
  ADD COLUMN IF NOT EXISTS imagem_tipo VARCHAR(30);
ALTER TABLE vendas_de_bolo.bolos
  ADD COLUMN IF NOT EXISTS bolo_base_id INTEGER REFERENCES vendas_de_bolo.bolos(id) ON DELETE CASCADE;
ALTER TABLE vendas_de_bolo.bolos
  ADD COLUMN IF NOT EXISTS cobertura_id INTEGER REFERENCES vendas_de_bolo.bolos(id) ON DELETE CASCADE;

ALTER TABLE vendas_de_bolo.bolos
  ADD COLUMN IF NOT EXISTS tag_promocional VARCHAR(40) NOT NULL DEFAULT '';

ALTER TABLE vendas_de_bolo.bolos DROP CONSTRAINT IF EXISTS bolos_categoria_check;
ALTER TABLE vendas_de_bolo.bolos ADD CONSTRAINT bolos_categoria_check
  CHECK (categoria IN ('comum', 'com_cobertura', 'sobremesas', 'coberturas', 'bolos_cobertura'));

ALTER TABLE vendas_de_bolo.bolos DROP CONSTRAINT IF EXISTS bolos_combinacao_refs_check;
ALTER TABLE vendas_de_bolo.bolos ADD CONSTRAINT bolos_combinacao_refs_check CHECK (
  (categoria = 'bolos_cobertura' AND bolo_base_id IS NOT NULL AND cobertura_id IS NOT NULL)
  OR (categoria <> 'bolos_cobertura' AND bolo_base_id IS NULL AND cobertura_id IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_bolos_ativos ON vendas_de_bolo.bolos (ativo);
CREATE INDEX IF NOT EXISTS idx_bolos_quantidade ON vendas_de_bolo.bolos (quantidade_disponivel);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bolos_combinacao_unica
  ON vendas_de_bolo.bolos (bolo_base_id, cobertura_id)
  WHERE categoria = 'bolos_cobertura';

CREATE TABLE IF NOT EXISTS vendas_de_bolo.pedidos (
  id SERIAL PRIMARY KEY,
  codigo VARCHAR(24) UNIQUE NOT NULL,
  nome_cliente VARCHAR(120) NOT NULL,
  whatsapp_cliente VARCHAR(30) NOT NULL,
  bloco VARCHAR(30) NOT NULL,
  apartamento VARCHAR(30) NOT NULL,
  observacoes TEXT,
  forma_pagamento VARCHAR(20) NOT NULL DEFAULT 'credito',
  valor_total NUMERIC(10, 2) NOT NULL CHECK (valor_total >= 0),
  status VARCHAR(30) NOT NULL DEFAULT 'pendente',
  idempotencia_chave VARCHAR(128),
  idempotencia_hash VARCHAR(64),
  criado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE vendas_de_bolo.pedidos
  ADD COLUMN IF NOT EXISTS forma_pagamento VARCHAR(20) NOT NULL DEFAULT 'credito';
ALTER TABLE vendas_de_bolo.pedidos
  ADD COLUMN IF NOT EXISTS idempotencia_chave VARCHAR(128);
ALTER TABLE vendas_de_bolo.pedidos
  ADD COLUMN IF NOT EXISTS idempotencia_hash VARCHAR(64);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'pedidos_forma_pagamento_check'
      AND connamespace = 'vendas_de_bolo'::regnamespace
  ) THEN
    ALTER TABLE vendas_de_bolo.pedidos
      ADD CONSTRAINT pedidos_forma_pagamento_check
      CHECK (forma_pagamento IN ('pix', 'credito'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pedidos_criado_em ON vendas_de_bolo.pedidos (criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_pedidos_status ON vendas_de_bolo.pedidos (status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pedidos_idempotencia
  ON vendas_de_bolo.pedidos (idempotencia_chave)
  WHERE idempotencia_chave IS NOT NULL;

CREATE TABLE IF NOT EXISTS vendas_de_bolo.itens_pedido (
  id SERIAL PRIMARY KEY,
  pedido_id INTEGER NOT NULL REFERENCES vendas_de_bolo.pedidos(id) ON DELETE CASCADE,
  bolo_id INTEGER REFERENCES vendas_de_bolo.bolos(id) ON DELETE SET NULL,
  nome_bolo VARCHAR(150) NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  preco_unitario NUMERIC(10, 2) NOT NULL CHECK (preco_unitario >= 0),
  subtotal NUMERIC(10, 2) NOT NULL CHECK (subtotal >= 0)
);

ALTER TABLE vendas_de_bolo.itens_pedido ALTER COLUMN bolo_id DROP NOT NULL;
ALTER TABLE vendas_de_bolo.itens_pedido DROP CONSTRAINT IF EXISTS itens_pedido_bolo_id_fkey;
ALTER TABLE vendas_de_bolo.itens_pedido ADD CONSTRAINT itens_pedido_bolo_id_fkey
  FOREIGN KEY (bolo_id) REFERENCES vendas_de_bolo.bolos(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_itens_pedido_pedido ON vendas_de_bolo.itens_pedido (pedido_id);

CREATE TABLE IF NOT EXISTS vendas_de_bolo.logs (
  id BIGSERIAL PRIMARY KEY,
  pedido_id INTEGER REFERENCES vendas_de_bolo.pedidos(id) ON DELETE SET NULL,
  bolo_id INTEGER REFERENCES vendas_de_bolo.bolos(id) ON DELETE SET NULL,
  tipo VARCHAR(40) NOT NULL,
  descricao TEXT NOT NULL,
  quantidade_anterior INTEGER,
  quantidade_nova INTEGER,
  criado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_logs_criado_em ON vendas_de_bolo.logs (criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_logs_pedido ON vendas_de_bolo.logs (pedido_id);

CREATE TABLE IF NOT EXISTS vendas_de_bolo.carrinhos_reserva (
  token_hash TEXT PRIMARY KEY,
  versao INTEGER NOT NULL DEFAULT 0,
  atualizado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS vendas_de_bolo.reservas_carrinho (
  token_hash TEXT NOT NULL REFERENCES vendas_de_bolo.carrinhos_reserva(token_hash) ON DELETE CASCADE,
  bolo_id INTEGER NOT NULL REFERENCES vendas_de_bolo.bolos(id) ON DELETE CASCADE,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  expira_em TIMESTAMP WITH TIME ZONE NOT NULL,
  PRIMARY KEY (token_hash, bolo_id)
);

CREATE INDEX IF NOT EXISTS idx_reservas_carrinho_bolo_expira
  ON vendas_de_bolo.reservas_carrinho (bolo_id, expira_em);

CREATE TABLE IF NOT EXISTS vendas_de_bolo.registros_reservas (
  id BIGSERIAL PRIMARY KEY,
  token_hash TEXT NOT NULL,
  bolo_id INTEGER,
  nome_bolo TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  iniciado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expira_em TIMESTAMP WITH TIME ZONE NOT NULL,
  encerrado_em TIMESTAMP WITH TIME ZONE,
  motivo_encerramento TEXT,
  pedido_id INTEGER REFERENCES vendas_de_bolo.pedidos(id) ON DELETE SET NULL,
  origem TEXT NOT NULL DEFAULT 'evento'
);

CREATE INDEX IF NOT EXISTS idx_registros_reservas_ativo
  ON vendas_de_bolo.registros_reservas (token_hash, bolo_id)
  WHERE encerrado_em IS NULL;

CREATE OR REPLACE VIEW vendas_de_bolo.historico_reservas AS
WITH moment AS MATERIALIZED (
  SELECT clock_timestamp() AS value
)
SELECT
  registros_reservas.id,
  registros_reservas.token_hash,
  registros_reservas.bolo_id,
  registros_reservas.nome_bolo,
  registros_reservas.quantidade,
  registros_reservas.iniciado_em,
  registros_reservas.expira_em,
  COALESCE(
    registros_reservas.encerrado_em,
    CASE
      WHEN registros_reservas.expira_em <= moment.value THEN registros_reservas.expira_em
      ELSE NULL::timestamp with time zone
    END
  ) AS encerrado_em,
  COALESCE(
    registros_reservas.motivo_encerramento,
    CASE
      WHEN registros_reservas.expira_em <= moment.value THEN 'expirada'::text
      ELSE NULL::text
    END
  ) AS motivo_encerramento,
  registros_reservas.pedido_id,
  registros_reservas.origem,
  (registros_reservas.encerrado_em IS NULL AND registros_reservas.expira_em > moment.value) AS reserva_ativa
FROM vendas_de_bolo.registros_reservas
CROSS JOIN moment;

CREATE OR REPLACE FUNCTION vendas_de_bolo.revogar_sessoes_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.senha_hash IS DISTINCT FROM OLD.senha_hash
    OR NEW.nome_usuario IS DISTINCT FROM OLD.nome_usuario
    OR NEW.ativo IS DISTINCT FROM OLD.ativo THEN
    DELETE FROM vendas_de_bolo.sessoes_admin WHERE usuario_id = OLD.id;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS revogar_sessoes_admin ON vendas_de_bolo.usuarios;
CREATE TRIGGER revogar_sessoes_admin
  AFTER UPDATE ON vendas_de_bolo.usuarios
  FOR EACH ROW
  EXECUTE FUNCTION vendas_de_bolo.revogar_sessoes_admin();

CREATE OR REPLACE FUNCTION vendas_de_bolo.registrar_ciclo_reserva()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  operation text := current_setting('vendas_de_bolo.audit_operation', true);
  event_time timestamptz := clock_timestamp();
  reason text;
  associated_order integer;
  cake_name text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF operation = 'order_create' THEN
      SELECT id INTO associated_order FROM vendas_de_bolo.pedidos
        WHERE idempotencia_chave = current_setting('vendas_de_bolo.audit_idempotency_key', true);
      IF associated_order IS NOT NULL THEN reason := 'comprada'; END IF;
    END IF;
    IF reason IS NULL THEN
      IF OLD.expira_em <= event_time THEN
        reason := 'expirada';
      ELSIF NOT EXISTS (SELECT 1 FROM vendas_de_bolo.bolos WHERE id = OLD.bolo_id) THEN
        reason := 'produto_excluido';
      ELSE
        reason := 'removida';
      END IF;
    END IF;
    UPDATE vendas_de_bolo.registros_reservas SET
      encerrado_em = CASE WHEN reason = 'expirada' THEN OLD.expira_em ELSE event_time END,
      motivo_encerramento = reason,
      pedido_id = associated_order
      WHERE token_hash = OLD.token_hash AND bolo_id = OLD.bolo_id AND encerrado_em IS NULL;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.expira_em <= event_time AND NEW.expira_em > OLD.expira_em THEN
      UPDATE vendas_de_bolo.registros_reservas SET
        encerrado_em = OLD.expira_em,
        motivo_encerramento = 'expirada'
        WHERE token_hash = OLD.token_hash AND bolo_id = OLD.bolo_id AND encerrado_em IS NULL;
    ELSE
      UPDATE vendas_de_bolo.registros_reservas SET
        quantidade = NEW.quantidade,
        expira_em = NEW.expira_em,
        encerrado_em = CASE WHEN NEW.expira_em <= event_time THEN
          CASE WHEN OLD.expira_em <= event_time THEN OLD.expira_em ELSE event_time END END,
        motivo_encerramento = CASE WHEN NEW.expira_em <= event_time THEN
          CASE WHEN OLD.expira_em <= event_time THEN 'expirada'
            WHEN operation = 'store_set' THEN 'loja_fechada' ELSE 'expirada' END END
        WHERE token_hash = OLD.token_hash AND bolo_id = OLD.bolo_id AND encerrado_em IS NULL;
      RETURN NEW;
    END IF;
  END IF;

  SELECT nome INTO cake_name FROM vendas_de_bolo.bolos WHERE id = NEW.bolo_id;
  INSERT INTO vendas_de_bolo.registros_reservas
    (token_hash, bolo_id, nome_bolo, quantidade, iniciado_em, expira_em, origem)
    VALUES (NEW.token_hash, NEW.bolo_id, COALESCE(cake_name, 'Produto excluido'),
      NEW.quantidade, event_time, NEW.expira_em, 'evento');
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS registrar_ciclo_reserva ON vendas_de_bolo.reservas_carrinho;
CREATE TRIGGER registrar_ciclo_reserva
  AFTER INSERT OR DELETE OR UPDATE ON vendas_de_bolo.reservas_carrinho
  FOR EACH ROW
  EXECUTE FUNCTION vendas_de_bolo.registrar_ciclo_reserva();
