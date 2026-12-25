-- Réserve les écritures à la fonction de signature vérifiée (les admins lisent via RLS).
-- Le privilège TRUNCATE contourne les politiques de lignes ; il n'est pas nécessaire au client.
begin;
revoke insert, update, delete, truncate, references, trigger on public.asp_doc_signatures from public, anon, authenticated;
grant select on public.asp_doc_signatures to authenticated;
commit;
