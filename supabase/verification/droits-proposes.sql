-- Proposition à étudier uniquement si la vérification confirme des droits manquants.
-- Ce fichier n'est pas une migration et n'est lancé par aucun contrôle.
begin;
grant execute on function public.asp_svc_archive(text, text),
  public.asp_svc_invitation(text), public.asp_svc_terminer(uuid) to service_role;
grant insert on table public.asp_archives, public.asp_documents to service_role;
grant select (id, retire_le), update (retire_le) on public.asp_documents to service_role;
commit;
