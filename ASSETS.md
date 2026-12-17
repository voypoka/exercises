# Материалы приложения

## Видео

48 файлов MP4 и их обложки в `media/` — фрагменты съёмок Goulart из [базы wger](https://wger.de/api/v2/video/). Авторство и разрешение опубликованы также в [истории проекта](https://github.com/wger-project/docs/blob/master/docs/changelog.rst). Исходники и эти производные файлы распространяются по [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Автор не связан с приложением.

[Список оригиналов](tools/videos.json) указывает ссылку на каждый ролик, идентификаторы упражнения и записи wger, SHA-256 исходника, начало фрагмента в секундах и частоту кадров. Применены обрезка по времени до 9 секунд, удаление звука, масштабирование до 1280 × 720, нормализация частоты до 30 или 60 кадров/с и сжатие H.264. Обложки взяты из тех же фрагментов. Для повторной обработки можно вызвать `pwsh -File tools/prepare.ps1 -Source C:\VideoCache` с существующей папкой и FFmpeg в PATH.

Четыре записи с источником `gymplan` в списке взяты из [Workout Free Videos](https://github.com/namnq/workout-free-videos/tree/723c84faac2cb6e09c3d3efda4e2b64753c3bd29). Автор проекта распространяет их по [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Оригинальные кадры воспроизводятся при 30 вместо 24 кадров/с, поэтому движение на 25% быстрее. Дополнительные кадры не синтезировались.

Полные разборы открываются по ссылкам из [каталога «Твой Тренер»](https://tvoytrener.com/navigacia.php?razdel=3). Дополнительные GIF © [Gym visual](https://gymvisual.com/) загружаются отдельно из [справочника](https://github.com/hasaneyldrm/exercises-dataset). Эти материалы не входят в дистрибутив.

## Иконка

[icon.png](icon.png) создана встроенным инструментом image_gen. Запрос для воспроизведения приведён ниже.

> Square full-bleed launcher icon for a professional strength training log called Muscle Map. A single bold geometric silhouette of an athletic upper back, with broad shoulders, symmetric angular trapezius and lats tapering into a powerful V. The stylized back is formed from two mirror pairs of sculpted mint jade and vivid sea-green shapes separated by precise black negative space for the spine, like a premium sports equipment emblem. No head, arms, text, letters or rim. Crisp graphic edges, subtle highlight bevels, iconic minimalist vector-like finish readable at 32 pixels. Center the emblem in the middle 60 percent of the square with ample breathing space for an Android circular mask. Entire background is solid deep graphite #101617 going all the way to all edges of the square, no rounded rectangle, no app mockup, no surrounding canvas, no frame, no drop shadow. One symbol only, no typography.

## Фото и дополнения к справочнику

Миниатюры исходных упражнений загружаются с [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset/blob/main/NOTICE.md) и принадлежат Gym visual. Для новых упражнений использованы сведения из [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) и ссылки на фотографии из этого каталога. Фотографии из этих двух каталогов загружаются по сети. Обложки встроенных видео входят в APK.
