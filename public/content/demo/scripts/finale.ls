-- Shared ending. Shows scene reset and sprite animation.

label final
  clear fade 0.25
  scene "classroom" fade 0.5
  show alice "alice" at center fade 0.4

  if trust >= 2
    say alice "Кажется, мы подружимся."
  elif trust == 1
    say alice "Ладно, посмотрим на тебя."
  else
    say alice "Может, ещё разойдёмся."
  end

  animate alice pulse duration 0.6
  say narrator "Начало положено."
  audio stop "theme"
  finish
