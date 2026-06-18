var H5P = H5P || {};

H5P.PhaserRPGPrototype = (function ($) {
  /**
   * Constructor function.
   *
   * @param {object} params Options for this library.
   * @param {int} contentId The content ID
   * @param {object} extras Extras.
   */
  function PhaserRPGPrototype(params, contentId, extras) {
    // Mescla os parâmetros vindos do editor (semantics) com os valores default
    this.params = $.extend(true, {
      characterName: 'Heroi',
      movementSpeed: 200,
      backgroundColor: '#000000'
    }, params);

    this.contentId = contentId;
    this.extras = extras;

    // Registra o listener nativo do H5P para lidar com redimensionamento de janela
    this.on('resize', this.resize, this);
  }

  /**
   * Método Attach, chamado pelo framework do H5P para inserir o conteúdo na página.
   *
   * @param {jQuery} $container O contêiner onde o conteúdo deve ser renderizado
   */
  PhaserRPGPrototype.prototype.attach = function ($container) {
    var self = this;
    this.$container = $container;

    $container.css('position', 'relative');

    // Cria a div wrapper dedicada para o jogo do Phaser
    this.$gameContainer = $('<div>', {
      'class': 'h5p-phaser-game-container',
      css: {
        width: '100%',
        height: '400px',
        overflow: 'hidden'
      }
    });

    // Cria os elementos do Modal
    this.$modalOverlay = $('<div>', {
      'class': 'h5p-phaser-modal-overlay'
    });

    this.$modalContentArea = $('<div>', {
      'class': 'h5p-phaser-modal-content'
    });

    this.$modalOverlay.append(this.$modalContentArea);

    // Cria a caixa de diálogo
    this.$dialogueBox = $('<div>', {
      'class': 'h5p-phaser-dialogue-box'
    });
    
    this.$dialogueText = $('<p>', {
      'class': 'dialogue-text'
    }).appendTo(this.$dialogueBox);

    this.$dialogueIndicator = $('<div>', {
      'class': 'dialogue-indicator',
      'text': '▼'
    }).appendTo(this.$dialogueBox);

    $container.append(this.$gameContainer);
    $container.append(this.$modalOverlay);
    $container.append(this.$dialogueBox);

    // Função para mostrar o diálogo
    this.showDialogue = function (interactionData, targetSprite) {
      if (interactionData && interactionData.npcDialogue && interactionData.npcDialogue.trim() !== '') {
        self.$dialogueText.text(interactionData.npcDialogue);
        self.$dialogueBox.css('display', 'block');
        
        var advanceDialogue = function() {
          self.$dialogueBox.css('display', 'none');
          self.$dialogueBox.off('click', advanceDialogue);
          $(document).off('keydown', spaceHandler);
          self.showInteraction(interactionData, targetSprite);
        };
        
        var spaceHandler = function(e) {
          if (e.code === 'Space' || e.key === ' ') {
            e.preventDefault();
            advanceDialogue();
          }
        };

        self.$dialogueBox.on('click', advanceDialogue);
        $(document).on('keydown', spaceHandler);
      } else {
        // Pula o diálogo se não existir
        self.showInteraction(interactionData, targetSprite);
      }
    };

    // Função para mostrar a interação (subconteúdo H5P)
    this.showInteraction = function (interactionData, targetSprite) {
      // Mostra a div do Modal
      self.$modalOverlay.css('display', 'flex');
      self.$modalContentArea.empty(); // Limpa o container antes de instanciar novo conteúdo

      if (!interactionData || !interactionData.action) {
        // Se não houver configuração de ação, apenas retoma
        self.closeInteraction(true, interactionData, targetSprite);
        return;
      }

      // Instancia o subconteúdo usando a API nativa
      var instance = H5P.newRunnable(interactionData.action, self.contentId, self.$modalContentArea, true, { parent: self });

      if (instance) {
        // Escuta os eventos do subconteúdo
        instance.on('xAPI', function (event) {
          // Verifica se é evento de "answered", "completed" ou se tem score
          var verb = event.getVerb();
          var hasScore = event.getScore() !== null;

          if (verb === 'answered' || verb === 'completed' || hasScore) {
            // Verifica se o evento indica sucesso
            var isSuccess = false;

            var score = event.getScore();
            var maxScore = event.getMaxScore();
            if (score !== null && maxScore !== null && maxScore > 0) {
              isSuccess = (score === maxScore);
            } else if (event.data && event.data.statement && event.data.statement.result) {
              isSuccess = event.data.statement.result.success === true;
            }

            if (isSuccess) {
              // Se acertou, fecha modal, destrói alvo e retoma jogo
              self.closeInteraction(true, interactionData, targetSprite);
            }
          }
        });
      }
    };

    this.closeInteraction = function (success, interactionData, targetSprite) {
      self.$modalOverlay.css('display', 'none');
      if (self.game && self.game.scene) {
        var mainScene = self.game.scene.getScene('MainScene');
        if (mainScene) {
          if (success) {
            // Destruir alvo se acertou
            mainScene.destroyTarget(targetSprite);
            
            // Lógica de inventário
            if (interactionData && interactionData.rewardItem) {
              var rewardItem = interactionData.rewardItem;
              if (rewardItem.trim() !== '') {
                var inventory = self.game.registry.get('inventory') || [];
                if (inventory.indexOf(rewardItem) === -1) {
                  inventory.push(rewardItem);
                  self.game.registry.set('inventory', inventory);
                }
                mainScene.showRewardFeedback(rewardItem);
              }
            }
          }
          mainScene.physics.resume();
        }
      }
    };

    // Definição da BootScene (Cena inicial, ideal para carregar assets futuramente)
    var BootScene = new Phaser.Class({
      Extends: Phaser.Scene,
      initialize: function BootScene() {
        Phaser.Scene.call(this, { key: 'BootScene' });
      },
      preload: function () {
        // Pega o caminho absoluto da biblioteca no H5P para evitar erro 404
        var libPath = H5P.getLibraryPath('H5P.PhaserRPGPrototype-1.0');
        this.load.spritesheet('player', libPath + '/images/player_spritesheet.png', { frameWidth: 24, frameHeight: 24 });

        var bgUrl = this.registry.get('bgUrl');
        if (bgUrl) {
          this.load.image('background', bgUrl);
        }
      },
      create: function () {
        this.scene.start('MainScene');
      }
    });

    // Definição da MainScene (Onde a lógica do jogo acontece)
    var MainScene = new Phaser.Class({
      Extends: Phaser.Scene,
      initialize: function MainScene() {
        Phaser.Scene.call(this, { key: 'MainScene' });
      },
      create: function () {
        // Recupera os parâmetros do H5P através do registry global do Phaser
        var charName = this.registry.get('characterName');
        var speed = this.registry.get('movementSpeed');
        var bgColor = this.registry.get('backgroundColor');

        // Aplica a cor de fundo escolhida no editor
        this.cameras.main.setBackgroundColor(bgColor);

        var bgImage;
        if (this.textures.exists('background')) {
          bgImage = this.add.image(0, 0, 'background').setOrigin(0, 0);
          this.physics.world.setBounds(0, 0, bgImage.width, bgImage.height);
          this.cameras.main.setBounds(0, 0, bgImage.width, bgImage.height);
        }

        var h5pInstance = this.registry.get('h5pInstance');
        var startX = h5pInstance.params.startX || this.cameras.main.centerX;
        var startY = h5pInstance.params.startY || this.cameras.main.centerY;

        // Cria o jogador usando o spritesheet
        this.player = this.physics.add.sprite(startX, startY, 'player');
        this.player.setCollideWorldBounds(true);

        // Cria as animações do jogador
        this.anims.create({
          key: 'walk-down',
          frames: this.anims.generateFrameNumbers('player', { start: 4, end: 7 }),
          frameRate: 10,
          repeat: -1
        });
        this.anims.create({
          key: 'walk-left',
          frames: this.anims.generateFrameNumbers('player', { start: 12, end: 15 }),
          frameRate: 10,
          repeat: -1
        });
        this.anims.create({
          key: 'walk-right',
          frames: this.anims.generateFrameNumbers('player', { start: 8, end: 11 }),
          frameRate: 10,
          repeat: -1
        });
        this.anims.create({
          key: 'walk-up',
          frames: this.anims.generateFrameNumbers('player', { start: 0, end: 3 }),
          frameRate: 10,
          repeat: -1
        });

        // Renderiza o texto com o Nome do Personagem
        this.nameText = this.add.text(this.player.x, this.player.y - 30, charName, {
          fontFamily: 'Arial',
          fontSize: '16px',
          fill: '#ffffff'
        }).setOrigin(0.5, 1);

        // Configura inputs de teclado
        this.cursors = this.input.keyboard.createCursorKeys();

        // Armazena a velocidade para o update loop
        this.movementSpeed = speed;

        var points = this.registry.get('interactionCoordinates') || [];
        this.interactionTargets = this.physics.add.staticGroup();

        points.forEach(function(point, index) {
          var h5pContentData = h5pInstance.params.interactionPoints ? h5pInstance.params.interactionPoints[index] : null;

          if (h5pContentData) {
            var color = 0xff0000; // red_square default
            if (h5pContentData.visualStyle === 'blue_square') {
              color = 0x0000ff;
            } else if (h5pContentData.visualStyle === 'yellow_square') {
              color = 0xffff00;
            }

            var target = this.add.rectangle(point.x, point.y, 40, 40, color);
            this.physics.add.existing(target, true);
            target.interactionData = h5pContentData;
            this.interactionTargets.add(target);
          }
        }, this);

        // Colisão
        this.physics.add.overlap(this.player, this.interactionTargets, function (player, target) {
          player.body.setVelocity(0);
          this.physics.pause();
          h5pInstance.showDialogue(target.interactionData, target);
        }, null, this);

        this.cameras.main.startFollow(this.player);

        // Zonas de colisão
        var collisionWalls = this.registry.get('collisionWalls') || [];
        this.walls = this.physics.add.staticGroup();

        collisionWalls.forEach(function (zona) {
          if (zona) {
            var wall = this.add.zone(zona.x, zona.y, zona.width, zona.height).setOrigin(0, 0);
            this.physics.add.existing(wall, true);
            wall.requiredItem = zona.requiredItem;
            this.walls.add(wall);
          }
        }, this);

        this.physics.add.collider(this.player, this.walls, this.handleWallCollision, this.processWallCollision, this);
      },
      destroyTarget: function (targetSprite) {
        if (targetSprite) {
          targetSprite.destroy();
        }
      },
      showRewardFeedback: function (itemName) {
        var feedbackText = this.add.text(this.player.x, this.player.y, '+ ' + itemName, {
          fontFamily: 'Arial',
          fontSize: '20px',
          fill: '#00ff00',
          stroke: '#000000',
          strokeThickness: 3
        }).setOrigin(0.5, 1);

        this.tweens.add({
          targets: feedbackText,
          y: '-=50',
          alpha: 0,
          duration: 1500,
          ease: 'Power2',
          onComplete: function () {
            feedbackText.destroy();
          }
        });
      },
      processWallCollision: function (player, wall) {
        if (!wall.requiredItem) return true;
        
        var inventory = this.registry.get('inventory') || [];
        if (inventory.indexOf(wall.requiredItem) !== -1) {
          return false; // o jogador tem a chave, ignora a colisão
        }
        return true; // não tem a chave, bloqueia
      },
      handleWallCollision: function (player, wall) {
        if (wall.requiredItem) {
          // debounce manual para não spamar mensagem
          if (this.lastMessageTime && this.time.now - this.lastMessageTime < 2000) return;
          this.lastMessageTime = this.time.now;

          var feedbackText = this.add.text(this.player.x, this.player.y - 20, 'Falta: ' + wall.requiredItem, {
            fontFamily: 'Arial',
            fontSize: '16px',
            fill: '#ff0000',
            stroke: '#000000',
            strokeThickness: 3
          }).setOrigin(0.5, 1);

          this.tweens.add({
            targets: feedbackText,
            y: '-=30',
            alpha: 0,
            duration: 1500,
            ease: 'Power2',
            onComplete: function () {
              feedbackText.destroy();
            }
          });
        }
      },
      update: function () {
        // Zera a velocidade a cada frame
        this.player.setVelocity(0);

        var isMoving = false;

        // Lida com a movimentação baseada na "Velocidade de Movimento" do H5P
        if (this.cursors.left.isDown) {
          this.player.setVelocityX(-this.movementSpeed);
          this.player.anims.play('walk-left', true);
          isMoving = true;
        } else if (this.cursors.right.isDown) {
          this.player.setVelocityX(this.movementSpeed);
          this.player.anims.play('walk-right', true);
          isMoving = true;
        } else if (this.cursors.up.isDown) {
          this.player.setVelocityY(-this.movementSpeed);
          this.player.anims.play('walk-up', true);
          isMoving = true;
        } else if (this.cursors.down.isDown) {
          this.player.setVelocityY(this.movementSpeed);
          this.player.anims.play('walk-down', true);
          isMoving = true;
        }

        // Estado Idle (Parado)
        if (!isMoving) {
          this.player.anims.stop();
          this.player.setFrame(6);
        }

        // Faz o nome seguir o jogador
        this.nameText.setPosition(this.player.x, this.player.y - 30);
      }
    });

    // Configuração de inicialização do Phaser
    var config = {
      type: Phaser.AUTO,
      parent: this.$gameContainer.get(0), // Anexa diretamente à div wrapper DOM
      width: this.$gameContainer.width(),
      height: 400,
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { y: 0 },
          debug: false
        }
      },
      scene: [BootScene, MainScene]
    };

    // Inicializa a instância do jogo
    this.game = new Phaser.Game(config);
    this.game.registry.set('inventory', []);

    // Resolve caminho do background
    var bgUrl = null;
    var mapData = { walls: [], points: [] };
    if (this.params.scenario) {
      if (this.params.scenario.backgroundImage && this.params.scenario.backgroundImage.path) {
        bgUrl = H5P.getPath(this.params.scenario.backgroundImage.path, this.contentId);
      }
      if (this.params.scenario.collisionZonesMap) {
        try {
          var parsed = JSON.parse(this.params.scenario.collisionZonesMap);
          if (Array.isArray(parsed)) {
            mapData.walls = parsed;
          } else if (parsed && typeof parsed === 'object') {
            mapData.walls = parsed.walls || [];
            mapData.points = parsed.points || [];
          }
        } catch (e) {
          mapData = { walls: [], points: [] };
        }
      }
    }

    // Injeta os parâmetros do editor H5P no registry do Phaser para uso global
    this.game.registry.set('h5pInstance', this);
    this.game.registry.set('characterName', this.params.characterName);
    this.game.registry.set('movementSpeed', this.params.movementSpeed);
    this.game.registry.set('backgroundColor', this.params.backgroundColor);
    this.game.registry.set('bgUrl', bgUrl);
    this.game.registry.set('collisionWalls', mapData.walls);
    this.game.registry.set('interactionCoordinates', mapData.points);

    // Dispara um resize inicial para garantir o alinhamento
    this.trigger('resize');
  };

  /**
   * Tratamento do evento de redimensionamento responsivo.
   * Garante que o canvas do Phaser acompanhe mudanças de tela ou iframes do H5P.
   */
  PhaserRPGPrototype.prototype.resize = function () {
    if (!this.$container || !this.$gameContainer || !this.game) {
      return;
    }

    var width = this.$container.width();
    var height = 400; // Aqui você pode implementar uma lógica de proporção (aspect ratio) se preferir

    // Atualiza o CSS da wrapper
    this.$gameContainer.css({
      width: width + 'px',
      height: height + 'px'
    });

    // Avisa ao Phaser para recalcular as dimensões do Canvas interno
    this.game.scale.resize(width, height);
  };

  return PhaserRPGPrototype;
})(H5P.jQuery);
