-- Entry point. Other label modules are linked automatically via manifest.json.

label start
  scene "classroom" fade 0.6
  audio play "theme" loop

  say narrator "Первый учебный день. Класс гудит."
  show alice "alice" at left fade 0.4
  show bob "bob" at right fade 0.4
  animate bob pulse duration 0.6

  say alice "Привет! Ты новенький?"
  set trust = 0

  choice
    option "Поздороваться" goto greet
    option "Промолчать" goto ignore
    option "Спросить про школу" goto ask
  end
