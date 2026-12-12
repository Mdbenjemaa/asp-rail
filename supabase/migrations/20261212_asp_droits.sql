-- Fonction de déclencheur du matériel : jamais appelée directement.
revoke all on function public.asp_materiel_garde() from public, anon, authenticated;
