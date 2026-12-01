-- Body parts for people's own exercises: most were left as "Other". The add sheet now guesses the body part
-- (and whether it's weight × reps, a timed hold or minutes) from the name as you type; this guesses the body part
-- for the ones already added that are still "Other". Same rules as guessCat in js/exercises.js. Minutes ones stay "other".
-- Applied by GitHub Actions. Safe to run more than once.

create or replace function public.guess_ex_cat(p_name text) returns text language sql immutable as $$
  select case
    when p_name ~* $re$rear delt|reverse fly|reverse flye|face pull|upright row|後三角|反向飛鳥|面拉$re$ then 'shoulders'
    when p_name ~* $re$leg raise|knee raise|toes to bar|ab wheel|ab roller|舉腿|健腹輪$re$ then 'core'
    when p_name ~* $re$tricep dip|triceps dip|bench dip|wrist curl|三頭|二頭|前臂$re$ then 'arms'
    when p_name ~* $re$leg curl|leg extension|leg press|hamstring curl|nordic|calf|calves|小腿|腿彎舉|腿伸展|腿推$re$ then 'legs'
    when p_name ~* $re$squat|lunge|glute|hip thrust|bridge|step.?up|rdl|romanian|stiff.?leg|hamstring|quad|adductor|abductor|bulgarian|split squat|sled|leg\M|legs|腿|蹲|臀|弓步$re$ then 'legs'
    when p_name ~* $re$\mabs?\M|crunch|plank|sit.?up|oblique|core|russian twist|hollow|dead.?bug|v.?up|woodchop|pallof|腹|核心|平板|捲腹|仰臥起坐$re$ then 'core'
    when p_name ~* $re$bench|chest|pec\M|pecs|fly\M|flye|flys|push.?up|press.?up|\mdips?\M|svend|胸|臥推|夾胸|飛鳥|掌上壓$re$ then 'chest'
    when p_name ~* $re$shoulder|ohp|overhead press|military|lateral raise|side raise|front raise|delt|arnold|landmine press|肩|推舉|側平舉|前平舉$re$ then 'shoulders'
    when p_name ~* $re$\mrows?\M|pulldown|pull.?down|pull.?up|chin.?up|\mlat\M|lats|deadlift|back|shrug|trap|hyperextension|back extension|good morning|rack pull|pullover|背|划船|引體|下拉|硬拉|聳肩$re$ then 'back'
    when p_name ~* $re$curl|bicep|tricep|skull|pushdown|push.?down|hammer|preacher|kickback|extension|forearm|grip|arm\M|arms|彎舉|手臂|臂$re$ then 'arms'
    else 'other' end
$$;

update public.custom_exercises set cat = public.guess_ex_cat(name)
 where cat = 'other' and kind <> 'minutes' and public.guess_ex_cat(name) <> 'other';
