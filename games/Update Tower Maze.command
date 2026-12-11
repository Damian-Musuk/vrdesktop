#!/bin/bash

# Automatically detect the "games" folder where this script is located
GAMES_DIR="$(cd "$(dirname "$0")" && pwd)"
DOWNLOADS_DIR="$HOME/Downloads"

SOURCE_FILE="$DOWNLOADS_DIR/3d_tower_maze.html"
DEST_FILE="$GAMES_DIR/3d_tower_maze.html"
BACKUP_FILE="$GAMES_DIR/3d_tower_maze_backup.html"

# 1. Check if the new file exists in Downloads
if [ -f "$SOURCE_FILE" ]; then
    echo "New version found in Downloads!"

    # 2. Rename the existing file in the games folder to backup (if it exists)
    if [ -f "$DEST_FILE" ]; then
        mv -f "$DEST_FILE" "$BACKUP_FILE"
        echo "Backed up old version to 3d_tower_maze_backup.html"
    fi

    # 3. Move the new version from Downloads to games
    mv "$SOURCE_FILE" "$DEST_FILE"
    echo "Successfully moved new 3d_tower_maze.html into your games folder!"
else
    echo "No file named '3d_tower_maze.html' was found in your Downloads folder."
    echo "Nothing was changed."
fi

echo ""
echo "Done! You can close this window."
