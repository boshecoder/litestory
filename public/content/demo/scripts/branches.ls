-- Branch labels can live in a separate file.

label greet
  say narrator "Ты улыбаешься и киваешь."
  set trust += 2
  say alice "Отлично, у нас тут не кусаются."
  jump final

label ignore
  say narrator "Ты отводишь взгляд."
  set trust -= 1
  say bob "Неразговорчивый какой-то."
  jump final

label ask
  say narrator "Ты спрашиваешь, как тут с учителями."
  set trust += 1
  say alice "Смотря к кому. К математику лучше не опаздывать."
  jump final
