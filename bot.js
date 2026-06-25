import { Client, Collection, GatewayIntentBits, PermissionsBitField, ChannelType, ButtonStyle, ActionRowBuilder, ButtonBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, EmbedBuilder } from 'discord.js';
import dotenv from 'dotenv';

dotenv.config();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.DirectMessages,
  ],
});

// ========== الإعدادات ==========
const CONFIG = {
  // IDs التي يجب حمايتها (ضع الـ IDs هنا)
  protectedRoles: [], // مثال: ['123456789', '987654321']
  protectedChannels: [], // مثال: ['123456789']

  // الرتب
  adminRoleId: '', // رتبة الأدمن
  boyRoleId: '', // رتبة الولد
  girlRoleId: '', // رتبة البنت
  verifiedRoleId: '', // رتبة بعد التحقق

  // التكت
  ticketCategoryId: '', // قسم التكتات
  ticketChannelId: '', // قناة إنشاء التكتات
  ticketLogChannelId: '', // قناة سجل التكتات

  // سبام
  spamThreshold: 5, // عدد الرسائل المسموحة
  spamTimeWindow: 3000, // الوقت بالميلي ثانية

  // رسائل الترحيب
  welcomeChannelId: '', // قناة الترحيب
  genderQuestionChannelId: '', // قناة سؤال الجنس

  // إعدادات السيرفر
  serverName: 'سيرفر عراق بابلون', // اسم السيرفر المعروض في الترحيب
  welcomeMessage: 'مرحباً بك في سيرفر عراق بابلون', // رسالة الترحيب

  // مالك السيرفر (لتشغيل أوامر معينة)
  ownerId: '', // آيدي مالك السيرفر
};

// ========== المتغيرات ==========
const spamTracker = new Collection();
const cooldowns = new Collection();
const tickets = new Collection();
let pendingVerification = new Collection();

// ========== تشغيل البوت ==========
client.on('ready', () => {
  console.log(`✅ البوت يعمل: ${client.user.tag}`);
  console.log(`📌 عدد السيرفرات: ${client.guilds.cache.size}`);

  // تحديث حالة البوت
  client.user.setActivity('حماية السيرفر', { type: 'WATCHING' });

  // إذا لم يتم تحديد الرتب، أنشئها
  createDefaultRoles();
});

// ========== إنشاء الرتب الافتراضية ==========
async function createDefaultRoles() {
  const guilds = client.guilds.cache;

  for (const [guildId, guild] of guilds) {
    try {
      // إنشاء رتبة الأدمن
      if (!CONFIG.adminRoleId) {
        let adminRole = guild.roles.cache.find(r => r.name === 'Admin Bot');
        if (!adminRole) {
          adminRole = await guild.roles.create({
            name: 'Admin Bot',
            color: 'Red',
            permissions: [PermissionsBitField.Flags.Administrator],
          });
          CONFIG.adminRoleId = adminRole.id;
        } else {
          CONFIG.adminRoleId = adminRole.id;
        }
      }

      // إنشاء رتبة الولد
      if (!CONFIG.boyRoleId) {
        let boyRole = guild.roles.cache.find(r => r.name === 'ولد');
        if (!boyRole) {
          boyRole = await guild.roles.create({
            name: 'ولد',
            color: 'Blue',
          });
          CONFIG.boyRoleId = boyRole.id;
        } else {
          CONFIG.boyRoleId = boyRole.id;
        }
      }

      // إنشاء رتبة البنت
      if (!CONFIG.girlRoleId) {
        let girlRole = guild.roles.cache.find(r => r.name === 'بنت');
        if (!girlRole) {
          girlRole = await guild.roles.create({
            name: 'بنت',
            color: 'Pink',
          });
          CONFIG.girlRoleId = girlRole.id;
        } else {
          CONFIG.girlRoleId = girlRole.id;
        }
      }

      console.log(`✅ تم إنشاء/التحقق من الرتب في سيرفر: ${guild.name}`);
    } catch (error) {
      console.error(`❌ خطأ في إنشاء الرتب في سيرفر ${guild.name}:`, error.message);
    }
  }
}

// ========== حماية الرتب ==========
client.on('roleUpdate', async (oldRole, newRole) => {
  // تحقق إذا الرتبة محمية
  if (CONFIG.protectedRoles.includes(oldRole.id) || isAdminRole(newRole)) {
    const auditLog = await oldRole.guild.fetchAuditLogs({ limit: 1, type: 'ROLE_UPDATE' });
    const entry = auditLog.entries.first();

    if (entry && entry.executor) {
      const moderator = entry.executor;

      // تحقق إذا الشخص ليس أدمن
      if (!await isAdmin(moderator)) {
        // إعادة الرتبة
        await newRole.edit({
          name: oldRole.name,
          color: oldRole.color,
          permissions: oldRole.permissions,
          hoist: oldRole.hoist,
          mentionable: oldRole.mentionable,
        });

        // إبلاغ
        const logChannel = oldRole.guild.channels.cache.find(c => c.name === 'bot-logs');
        if (logChannel) {
          const embed = new EmbedBuilder()
            .setTitle('⚠️ محاولة تعديل رتبة محمية')
            .setColor('Orange')
            .addFields(
              { name: 'الرتبة', value: oldRole.name, inline: true },
              { name: 'بواسطة', value: moderator.tag, inline: true },
              { name: 'تم الإلغاء', value: '✅', inline: true }
            )
            .setTimestamp();

          await logChannel.send({ embeds: [embed] });
        }

        // حذف الرتبة إذا تم إنشاؤها
        if (newRole.name !== oldRole.name || newRole.color !== oldRole.color) {
          await newRole.edit({
            name: oldRole.name,
            color: oldRole.color,
            permissions: oldRole.permissions,
          });
        }
      }
    }
  }
});

client.on('roleDelete', async (role) => {
  if (CONFIG.protectedRoles.includes(role.id) || isAdminRole(role)) {
    const auditLog = await role.guild.fetchAuditLogs({ limit: 1, type: 'ROLE_DELETE' });
    const entry = auditLog.entries.first();

    if (entry && entry.executor) {
      const moderator = entry.executor;

      if (!await isAdmin(moderator)) {
        // إعادة الرتبة
        await role.guild.roles.create({
          name: role.name,
          color: role.color,
          permissions: role.permissions,
          hoist: role.hoist,
          mentionable: role.mentionable,
        });

        const logChannel = role.guild.channels.cache.find(c => c.name === 'bot-logs');
        if (logChannel) {
          const embed = new EmbedBuilder()
            .setTitle('⚠️ محاولة حذف رتبة محمية')
            .setColor('Red')
            .addFields(
              { name: 'الرتبة', value: role.name, inline: true },
              { name: 'بواسطة', value: moderator.tag, inline: true },
              { name: 'تم الإلغاء', value: '✅', inline: true }
            )
            .setTimestamp();

          await logChannel.send({ embeds: [embed] });
        }
      }
    }
  }
});

// ========== حماية الرومات ==========
client.on('channelUpdate', async (oldChannel, newChannel) => {
  if (CONFIG.protectedChannels.includes(oldChannel.id) || isImportantChannel(oldChannel)) {
    const auditLog = await oldChannel.guild.fetchAuditLogs({ limit: 1, type: 'CHANNEL_UPDATE' });
    const entry = auditLog.entries.first();

    if (entry && entry.executor) {
      const moderator = entry.executor;

      if (!await isAdmin(moderator)) {
        await newChannel.edit({
          name: oldChannel.name,
          topic: oldChannel.topic,
          nsfw: oldChannel.nsfw,
          bitrate: oldChannel.bitrate,
          userLimit: oldChannel.userLimit,
          rateLimitPerUser: oldChannel.rateLimitPerUser,
        });

        const logChannel = newChannel.guild.channels.cache.find(c => c.name === 'bot-logs');
        if (logChannel) {
          const embed = new EmbedBuilder()
            .setTitle('⚠️ محاولة تعديل قناة محمية')
            .setColor('Orange')
            .addFields(
              { name: 'القناة', value: oldChannel.name, inline: true },
              { name: 'بواسطة', value: moderator.tag, inline: true },
              { name: 'تم الإلغاء', value: '✅', inline: true }
            )
            .setTimestamp();

          await logChannel.send({ embeds: [embed] });
        }
      }
    }
  }
});

client.on('channelDelete', async (channel) => {
  if (CONFIG.protectedChannels.includes(channel.id) || isImportantChannel(channel)) {
    const auditLog = await channel.guild.fetchAuditLogs({ limit: 1, type: 'CHANNEL_DELETE' });
    const entry = auditLog.entries.first();

    if (entry && entry.executor) {
      const moderator = entry.executor;

      if (!await isAdmin(moderator)) {
        // إعادة القناة
        const newChannel = await channel.clone();

        const logChannel = channel.guild.channels.cache.find(c => c.name === 'bot-logs');
        if (logChannel) {
          const embed = new EmbedBuilder()
            .setTitle('⚠️ محاولة حذف قناة محمية')
            .setColor('Red')
            .addFields(
              { name: 'القناة', value: channel.name, inline: true },
              { name: 'بواسطة', value: moderator.tag, inline: true },
              { name: 'تم الإلغاء', value: '✅', inline: true }
            )
            .setTimestamp();

          await logChannel.send({ embeds: [embed] });
        }
      }
    }
  }
});

// ========== منع السبام ==========
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (!message.guild) return;

  // تحقق من السبام
  await checkSpam(message);

  // تحقق من الأوامر
  if (message.content.startsWith('!')) {
    await handleCommand(message);
  }
});

async function checkSpam(message) {
  const userId = message.author.id;

  //初始化用户的追踪数据
  if (!spamTracker.has(userId)) {
    spamTracker.set(userId, {
      messages: [],
      lastReset: Date.now(),
    });
  }

  const userData = spamTracker.get(userId);
  const now = Date.now();

  //重置计数器如果时间窗口已过
  if (now - userData.lastReset > CONFIG.spamTimeWindow * 2) {
    userData.messages = [];
    userData.lastReset = now;
  }

  //添加当前消息
  userData.messages.push(now);

  //过滤掉时间窗口外的旧消息
  userData.messages = userData.messages.filter(
    time => now - time < CONFIG.spamTimeWindow
  );

  //检查是否超过阈值
  if (userData.messages.length > CONFIG.spamThreshold) {
    //删除违规消息
    if (!message.deleted) {
      await message.delete().catch(() => {});
    }

    //给用户一个警告
    try {
      await message.author.send(`⚠️ ${message.author} تم اكتشاف سبام! يرجى التوقف.`);
    } catch {
      //用户关闭了他的 DM
    }

    //增加超时
    const member = message.member;
    if (member) {
      const muteRole = message.guild.roles.cache.find(r => r.name === 'Muted');

      if (muteRole) {
        await member.roles.add(muteRole);

        setTimeout(async () => {
          if (member.roles.cache.has(muteRole.id)) {
            await member.roles.remove(muteRole).catch(() => {});
          }
        }, 60000); // دقيقه واحدة
      }
    }

    //日志
    const logChannel = message.guild.channels.cache.find(c => c.name === 'bot-logs');
    if (logChannel) {
      const embed = new EmbedBuilder()
        .setTitle('⚠️ تم اكتشاف سبام')
        .setColor('Yellow')
        .addFields(
          { name: 'المستخدم', value: message.author.tag, inline: true },
          { name: 'القناة', value: message.channel.name, inline: true },
          { name: 'الرسائل', value: `${userData.messages.length} رسالة`, inline: true }
        )
        .setTimestamp();

      await logChannel.send({ embeds: [embed] });
    }

    //重置计数器
    userData.messages = [];
    spamTracker.set(userId, userData);
  }
}

// ========== منع الباند والطرد الجماعي ==========
client.on('guildAuditLogEntryCreate', async (auditEntry, guild) => {
  const action = auditEntry.action;
  const executor = auditEntry.executor;

  //检查是否是批量操作
  if (!await isAdmin(executor)) {
    //批量踢人
    if (action === 'MEMBER_KICK') {
      const kicks = await guild.fetchAuditLogs({
        type: 'MEMBER_KICK',
        limit: 5
      });

      if (kills.entries.size >= 3) {
        const logChannel = guild.channels.cache.find(c => c.name === 'bot-logs');
        if (logChannel) {
          const embed = new EmbedBuilder()
            .setTitle('🚨 تنبيه: طرد جماعي!')
            .setColor('Red')
            .addFields(
              { name: 'بواسطة', value: executor.tag, inline: true },
              { name: 'عدد الطردات', value: `${kicks.entries.size}`, inline: true }
            )
            .setTimestamp();

          await logChannel.send({ embeds: [embed] });
        }
      }
    }

    //批量封禁
    if (action === 'MEMBER_BAN_ADD') {
      const bans = await guild.fetchAuditLogs({
        type: 'MEMBER_BAN_ADD',
        limit: 5
      });

      if (bans.entries.size >= 3) {
        const logChannel = guild.channels.cache.find(c => c.name === 'bot-logs');
        if (logChannel) {
          const embed = new EmbedBuilder()
            .setTitle('🚨 تنبيه: حظر جماعي!')
            .setColor('Red')
            .addFields(
              { name: 'بواسطة', value: executor.tag, inline: true },
              { name: 'عدد الحظارات', value: `${bans.entries.size}`, inline: true }
            )
            .setTimestamp();

          await logChannel.send({ embeds: [embed] });
        }
      }
    }
  }
});

// ========== نظام التكت ==========
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton() && !interaction.isModalSubmit()) return;

  //فتح تذكرة
  if (interaction.customId === 'open_ticket') {
    const modal = new ModalBuilder()
      .setCustomId('ticket_modal')
      .setTitle('إنشاء تذكرة جديدة');

    const subjectInput = new TextInputBuilder()
      .setCustomId('ticket_subject')
      .setLabel('موضوع التذكرة')
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setPlaceholder('اكتب موضوع التذكرة هنا...');

    const descriptionInput = new TextInputBuilder()
      .setCustomId('ticket_description')
      .setLabel('وصف المشكلة')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true)
      .setPlaceholder('اشرح مشكلتك بالتفصيل...');

    const firstActionRow = new ActionRowBuilder().addComponents(subjectInput);
    const secondActionRow = new ActionRowBuilder().addComponents(descriptionInput);

    modal.addComponents(firstActionRow, secondActionRow);

    await interaction.showModal(modal);
  }

  //معالجة نموذج التذكرة
  if (interaction.isModalSubmit() && interaction.customId === 'ticket_modal') {
    const subject = interaction.fields.getTextInputValue('ticket_subject');
    const description = interaction.fields.getTextInputValue('ticket_description');

    //إنشاء قناة التذكرة
    const guild = interaction.guild;
    const category = guild.channels.cache.get(CONFIG.ticketCategoryId);

    if (!category) {
      await interaction.reply({
        content: '❌ لم يتم إعداد نظام التكتات بشكل صحيح!',
        ephemeral: true
      });
      return;
    }

    const ticketNumber = tickets.size + 1;
    const ticketChannel = await guild.channels.create({
      name: `ticket-${ticketNumber}`,
      type: ChannelType.GuildText,
      parent: category.id,
      permissionOverwrites: [
        {
          id: guild.id,
          deny: [PermissionsBitField.Flags.ViewChannel],
        },
        {
          id: interaction.user.id,
          allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages],
        },
        {
          id: CONFIG.adminRoleId,
          allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages],
        },
      ],
    });

    //保存票务信息
    tickets.set(ticketChannel.id, {
      userId: interaction.user.id,
      subject,
      description,
      createdAt: Date.now(),
    });

    //发送确认消息
    const ticketEmbed = new EmbedBuilder()
      .setTitle('🎫 تذكرة جديدة')
      .setColor('Green')
      .addFields(
        { name: 'صاحب التذكرة', value: interaction.user.tag, inline: true },
        { name: 'الموضوع', value: subject, inline: true },
        { name: 'الوصف', value: description, inline: false }
      )
      .setTimestamp();

    const closeButton = new ButtonBuilder()
      .setCustomId('close_ticket')
      .setLabel('إغلاق التذكرة')
      .setStyle(ButtonStyle.Danger);

    const row = new ActionRowBuilder().addComponents(closeButton);

    await ticketChannel.send({ embeds: [ticketEmbed], components: [row] });

    await interaction.reply({
      content: `✅ تم إنشاء تذكرتك بنجاح! <#${ticketChannel.id}>`,
      ephemeral: true
    });

    //سجل التذكرة
    const logChannel = guild.channels.cache.get(CONFIG.ticketLogChannelId);
    if (logChannel) {
      const logEmbed = new EmbedBuilder()
        .setTitle('📝 تذكرة جديدة')
        .setColor('Blue')
        .addFields(
          { name: 'صاحب التذكرة', value: interaction.user.tag, inline: true },
          { name: 'الموضوع', value: subject, inline: true },
          { name: 'القناة', value: `<#${ticketChannel.id}>`, inline: true }
        )
        .setTimestamp();

      await logChannel.send({ embeds: [logEmbed] });
    }
  }

  //关闭票据
  if (interaction.customId === 'close_ticket') {
    const ticketData = tickets.get(interaction.channel.id);

    if (!ticketData) {
      await interaction.reply({
        content: '❌ هذه ليست تذكرة صالحة!',
        ephemeral: true
      });
      return;
    }

    const confirmEmbed = new EmbedBuilder()
      .setTitle('⚠️ تأكيد إغلاق التذكرة')
      .setDescription('هل أنت متأكد من إغلاق هذه التذكرة؟')
      .setColor('Orange');

    const confirmButton = new ButtonBuilder()
      .setCustomId('confirm_close')
      .setLabel('نعم، أغلق')
      .setStyle(ButtonStyle.Danger);

    const cancelButton = new ButtonBuilder()
      .setCustomId('cancel_close')
      .setLabel('إلغاء')
      .setStyle(ButtonStyle.Secondary);

    const row = new ActionRowBuilder().addComponents(confirmButton, cancelButton);

    await interaction.reply({ embeds: [confirmEmbed], components: [row] });
  }

  //确认关闭
  if (interaction.customId === 'confirm_close') {
    const ticketData = tickets.get(interaction.channel.id);

    if (ticketData) {
      tickets.delete(interaction.channel.id);
    }

    await interaction.channel.send('🔒 سيتم حذف هذه القناة خلال 5 ثواني...');

    setTimeout(async () => {
      await interaction.channel.delete().catch(() => {});
    }, 5000);
  }

  //取消关闭
  if (interaction.customId === 'cancel_close') {
    await interaction.reply({ content: '✅ تم إلغاء العملية.', ephemeral: true });
    await interaction.deleteReply().catch(() => {});
  }
});

// ========== التحقق من الجنس عند الدخول ==========
client.on('guildMemberAdd', async (member) => {
  // التحقق مما إذا كان المستخدم جديدًا
  const guild = member.guild;

  // البحث عن قناة التحقق (verify أو welcome)
  let verifyChannel = guild.channels.cache.get(CONFIG.genderQuestionChannelId);

  if (!verifyChannel) {
    // البحث عن قناة verify أو welcome
    verifyChannel = guild.channels.cache.find(
      c => c.name === 'verify' || c.name === 'welcome' || c.name === 'التحقق'
    );
  }

  // إذا لم توجد قناة تحقق، أنشئها
  if (!verifyChannel) {
    try {
      verifyChannel = await guild.channels.create({
        name: 'verify',
        type: ChannelType.GuildText,
        topic: '🎭 حدد جنسك هنا للمتابعة في السيرفر',
        position: 0,
      });
      CONFIG.genderQuestionChannelId = verifyChannel.id;
    } catch (error) {
      console.error('خطأ في إنشاء قناة التحقق:', error);
      // استخدم أول قناة نصية متاحة
      const textChannels = guild.channels.cache.filter(
        c => c.type === ChannelType.GuildText
      );
      if (textChannels.size > 0) {
        verifyChannel = textChannels.first();
      }
    }
  }

  if (!verifyChannel) return;

  // ===== إرسال رسالة الترحيب في روم التحقق =====
  const welcomeEmbed = new EmbedBuilder()
    .setTitle(`🎉 مرحباً بك يا ${member.user.username}!`)
    .setDescription(`**${CONFIG.welcomeMessage}**\n\n━━━━━━━━━━━━━━━━━━━━━\n\n📌 **يرجى تحديد جنسك للمتابعة في السيرفر:**\n\nاختر الزر المناسب أدناه حتى تتمكن من رؤية باقي الرومات والمشاركة.\n\n━━━━━━━━━━━━━━━━━━━━━`)
    .setColor('Purple')
    .addFields(
      {
        name: '👦 الولد',
        value: 'اضغط إذا كنت **ولد**',
        inline: true
      },
      {
        name: '👧 البنت',
        value: 'اضغط إذا كنت **بنت**',
        inline: true
      }
    )
    .setFooter({
      text: `${CONFIG.serverName} • نظام التحقق`,
      iconURL: guild.iconURL()
    })
    .setTimestamp();

  // أزرار اختيار الجنس
  const boyButton = new ButtonBuilder()
    .setCustomId(`gender_boy_${member.id}`)
    .setLabel('أنا ولد 👦')
    .setStyle(ButtonStyle.Primary)
    .setEmoji('👦');

  const girlButton = new ButtonBuilder()
    .setCustomId(`gender_girl_${member.id}`)
    .setLabel('أنا بنت 👧')
    .setStyle(ButtonStyle.Success)
    .setEmoji('👧');

  const row = new ActionRowBuilder().addComponents(boyButton, girlButton);

  // إرسال رسالة الترحيب في قناة التحقق
  await verifyChannel.send({
    content: `<@${member.id}>`,
    embeds: [welcomeEmbed],
    components: [row]
  });

  // حفظ بيانات التحقق
  pendingVerification.set(member.id, {
    channelId: verifyChannel.id,
    timestamp: Date.now(),
    guildId: guild.id,
  });

  // ===== إرسال رسالة DM ترحيبية =====
  try {
    const dmEmbed = new EmbedBuilder()
      .setTitle(`🎊 مرحباً بك في ${CONFIG.serverName}!`)
      .setColor('Gold')
      .setDescription(`مرحباً يا **${member.user.username}**!\n\n${CONFIG.welcomeMessage}\n\n📌 **الخطوة التالية:**\n اذهب إلى <#${verifyChannel.id}> وحدد جنسك للمتابعة.`)
      .addFields(
        { name: '🔗 رابط الدعوة', value: 'استخدم هذا الرابط لدعوة أصدقائك!' }
      )
      .setThumbnail(guild.iconURL())
      .setFooter({ text: 'نتمنى لك وقتاً سعيداً!' });

    await member.send({ embeds: [dmEmbed] });
  } catch {
    // المستخدم أغلق رسائله الخاصة
  }

  // ===== سجل الدخول =====
  const logChannel = guild.channels.cache.find(c => c.name === 'bot-logs');
  if (logChannel) {
    const logEmbed = new EmbedBuilder()
      .setTitle('👋 عضو جديد انضم!')
      .setColor('Green')
      .addFields(
        { name: 'العضو', value: `${member.user.tag}`, inline: true },
        { name: 'الآيدي', value: member.id, inline: true },
        { name: 'عدد الأعضاء', value: `${guild.memberCount}`, inline: true }
      )
      .setTimestamp();

    await logChannel.send({ embeds: [logEmbed] });
  }
});

//处理性别选择按钮
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;

  const customId = interaction.customId;

  //男孩按钮
  if (customId.startsWith('gender_boy_')) {
    const memberId = customId.replace('gender_boy_', '');

    if (interaction.user.id !== memberId) {
      await interaction.reply({
        content: '❌ لا يمكنك استخدام هذا الزر لشخص آخر!',
        ephemeral: true
      });
      return;
    }

    const guild = interaction.guild;
    const member = await guild.members.fetch(memberId);

    //分配男孩角色
    if (CONFIG.boyRoleId) {
      const boyRole = guild.roles.cache.get(CONFIG.boyRoleId);
      if (boyRole) {
        await member.roles.add(boyRole);
      }
    } else {
      //如果没有设置角色ID，创建或找到角色
      let boyRole = guild.roles.cache.find(r => r.name === 'ولد');
      if (!boyRole) {
        boyRole = await guild.roles.create({
          name: 'ولد',
          color: 'Blue',
        });
      }
      await member.roles.add(boyRole);
    }

    //删除待验证记录
    pendingVerification.delete(memberId);

    //确认消息
    const confirmEmbed = new EmbedBuilder()
      .setTitle('✅ تم التحقق بنجاح!')
      .setDescription(`مرحباً بك يا <@${memberId}>! استمتع في السيرفر 👦`)
      .setColor('Green');

    await interaction.reply({ embeds: [confirmEmbed], ephemeral: true });

    //尝试删除验证消息
    try {
      await interaction.message.delete();
    } catch {}
  }

  //女孩按钮
  if (customId.startsWith('gender_girl_')) {
    const memberId = customId.replace('gender_girl_', '');

    if (interaction.user.id !== memberId) {
      await interaction.reply({
        content: '❌ لا يمكنك استخدام هذا الزر لشخص آخر!',
        ephemeral: true
      });
      return;
    }

    const guild = interaction.guild;
    const member = await guild.members.fetch(memberId);

    //分配女孩角色
    if (CONFIG.girlRoleId) {
      const girlRole = guild.roles.cache.get(CONFIG.girlRoleId);
      if (girlRole) {
        await member.roles.add(girlRole);
      }
    } else {
      //如果没有设置角色ID，创建或找到角色
      let girlRole = guild.roles.cache.find(r => r.name === 'بنت');
      if (!girlRole) {
        girlRole = await guild.roles.create({
          name: 'بنت',
          color: 'Pink',
        });
      }
      await member.roles.add(girlRole);
    }

    //删除待验证记录
    pendingVerification.delete(memberId);

    //确认消息
    const confirmEmbed = new EmbedBuilder()
      .setTitle('✅ تم التحقق بنجاح!')
      .setDescription(`مرحباً بك يا <@${memberId}>! استمتع في السيرفر 👧`)
      .setColor('Green');

    await interaction.reply({ embeds: [confirmEmbed], ephemeral: true });

    //尝试删除验证消息
    try {
      await interaction.message.delete();
    } catch {}
  }
});

// ========== الأوامر ==========
async function handleCommand(message) {
  const args = message.content.slice(1).trim().split(/ +/);
  const command = args.shift().toLowerCase();
  const member = message.member;

  //فقط للأدمن
  if (!await isAdmin(member)) {
    if (command !== 'help' && command !== 'ping') {
      return;
    }
  }

  switch (command) {
    case 'help':
      await showHelp(message);
      break;

    case 'ping':
      await message.reply(`🏓 Pong! ${client.ws.ping}ms`);
      break;

    case 'setup':
      await setupBot(message);
      break;

    case 'setadminrole':
      await setAdminRole(message, args[0]);
      break;

    case 'setboyrole':
      await setBoyRole(message, args[0]);
      break;

    case 'setgirlrole':
      await setGirlRole(message, args[0]);
      break;

    case 'protectrole':
      await protectRole(message, args[0]);
      break;

    case 'protectchannel':
      await protectChannel(message, args[0]);
      break;

    case 'ticket':
      await sendTicketPanel(message);
      break;

    case 'lock':
      await lockChannel(message);
      break;

    case 'unlock':
      await unlockChannel(message);
      break;

    case 'clear':
      await clearMessages(message, parseInt(args[0]) || 10);
      break;

    case 'kick':
      await kickMember(message, args);
      break;

    case 'ban':
      await banMember(message, args);
      break;

    case 'unban':
      await unbanMember(message, args);
      break;

    case 'mute':
      await muteMember(message, args);
      break;

    case 'unmute':
      await unmuteMember(message, args);
      break;

    case 'setservername':
      await setServerName(message, args.join(' '));
      break;

    case 'setwelcome':
      await setWelcomeMessage(message, args.join(' '));
      break;

    case 'stats':
      await showServerStats(message);
      break;

    case 'setverifychannel':
      await setVerifyChannel(message, args[0]);
      break;
  }
}

// ========== مساعدة ==========
async function showHelp(message) {
  const helpEmbed = new EmbedBuilder()
    .setTitle('📚 قائمة أوامر البوت')
    .setColor('Blue')
    .setDescription('بوت حماية متكامل لسيرفر عراق بابلون')
    .addFields(
      { name: '🔧 أوامر عامة', value: `
\`!help\` - عرض هذه القائمة
\`!ping\` - فحص سرعة الاستجابة
\`!setup\` - إعداد البوت كامل
\`!stats\` - إحصائيات السيرفر
`, inline: false },
      { name: '🎭 نظام التحقق', value: `
\`!setverifychannel [id]\` - تعيين قناة التحقق
\`!setwelcome [رسالة]\` - تغيير رسالة الترحيب
\`!setservername [اسم]\` - تغيير اسم السيرفر
`, inline: false },
      { name: '🎫 نظام التكتات', value: `
\`!ticket\` - إنشاء لوحة التكتات
`, inline: false },
      { name: '🔒 قفل/فتح', value: `
\`!lock\` - قفل القناة الحالية
\`!unlock\` - فتح القناة الحالية
\`!clear [عدد]\` - حذف رسائل
`, inline: false },
      { name: '🛡️ أوامر الحماية', value: `
\`!setadminrole [id]\` - تعيين رتبة الأدمن
\`!setboyrole [id]\` - تعيين رتبة الولد
\`!setgirlrole [id]\` - تعيين رتبة البنت
\`!protectrole [id]\` - حماية رتبة
\`!protectchannel [id]\` - حماية قناة
`, inline: false },
      { name: '⚖️ أوامر الإشراف', value: `
\`!kick [@user] [سبب]\` - طرد مستخدم
\`!ban [@user] [سبب]\` - حظر مستخدم
\`!unban [id]\` - إلغاء حظر
\`!mute [@user]\` - كتم مستخدم
\`!unmute [@user]\` - إلغاء كتم
`, inline: false }
    )
    .setFooter({ text: `${CONFIG.serverName} • بوت الحماية` })
    .setTimestamp();

  await message.reply({ embeds: [helpEmbed] });
}

// ========== إعداد البوت ==========
async function setupBot(message) {
  const guild = message.guild;

  try {
    //创建日志频道
    let logChannel = guild.channels.cache.find(c => c.name === 'bot-logs');
    if (!logChannel) {
      logChannel = await guild.channels.create({
        name: 'bot-logs',
        type: ChannelType.GuildText,
        permissionOverwrites: [
          {
            id: guild.id,
            deny: [PermissionsBitField.Flags.ViewChannel],
          },
          {
            id: client.user.id,
            allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages],
          },
        ],
      });
    }

    //创建验证频道
    let verifyChannel = guild.channels.cache.find(c => c.name === 'verify');
    if (!verifyChannel) {
      verifyChannel = await guild.channels.create({
        name: 'verify',
        type: ChannelType.GuildText,
        topic: 'حدد جنسك هنا عند الدخول',
      });
    }

    //创建Muted角色
    let muteRole = guild.roles.cache.find(r => r.name === 'Muted');
    if (!muteRole) {
      muteRole = await guild.roles.create({
        name: 'Muted',
        color: 'Grey',
        permissions: [PermissionsBitField.Flags.SendMessages],
      });
    }

    //创建工单类别
    let ticketCategory = guild.channels.cache.find(c => c.name === 'tickets');
    if (!ticketCategory) {
      ticketCategory = await guild.channels.create({
        name: 'tickets',
        type: ChannelType.GuildCategory,
      });
    }

    //创建工单日志频道
    let ticketLogChannel = guild.channels.cache.find(c => c.name === 'ticket-logs');
    if (!ticketLogChannel) {
      ticketLogChannel = await guild.channels.create({
        name: 'ticket-logs',
        type: ChannelType.GuildText,
        parent: ticketCategory.id,
      });
    }

    //创建工单创建频道
    let ticketChannel = guild.channels.cache.find(c => c.name === 'create-ticket');
    if (!ticketChannel) {
      ticketChannel = await guild.channels.create({
        name: 'create-ticket',
        type: ChannelType.GuildText,
        parent: ticketCategory.id,
        topic: 'اضغط على الزر لإنشاء تذكرة',
      });
    }

    //更新配置
    CONFIG.genderQuestionChannelId = verifyChannel.id;
    CONFIG.ticketCategoryId = ticketCategory.id;
    CONFIG.ticketChannelId = ticketChannel.id;
    CONFIG.ticketLogChannelId = ticketLogChannel.id;

    //发送工单面板
    await sendTicketPanelToChannel(ticketChannel);

    const setupEmbed = new EmbedBuilder()
      .setTitle('✅ تم إعداد البوت بنجاح!')
      .setColor('Green')
      .addFields(
        { name: '📝 سجلات البوت', value: `<#${logChannel.id}>`, inline: true },
        { name: '🔐 قناة التحقق', value: `<#${verifyChannel.id}>`, inline: true },
        { name: '🎫 قسم التكتات', value: `<#${ticketChannel.id}>`, inline: true }
      )
      .setTimestamp();

    await message.reply({ embeds: [setupEmbed] });
  } catch (error) {
    console.error('خطأ في الإعداد:', error);
    await message.reply('❌ حدث خطأ أثناء الإعداد!');
  }
}

//发送工单面板到指定频道
async function sendTicketPanelToChannel(channel) {
  const ticketEmbed = new EmbedBuilder()
    .setTitle('🎫 نظام التكتات')
    .setDescription('اضغط على الزر أدناه لإنشاء تذكرة جديدة')
    .setColor('Blue')
    .addFields(
      { name: 'كيفية الاستخدام', value: '1. اضغط على الزر "إنشاء تذكرة"\n2. اكتب موضوع ووصف المشكلة\n3. انتظر حتى يتم الرد عليك' }
    )
    .setTimestamp();

  const openButton = new ButtonBuilder()
    .setCustomId('open_ticket')
    .setLabel('إنشاء تذكرة 🎫')
    .setStyle(ButtonStyle.Primary);

  const row = new ActionRowBuilder().addComponents(openButton);

  await channel.send({ embeds: [ticketEmbed], components: [row] });
}

//发送工单面板
async function sendTicketPanel(message) {
  await sendTicketPanelToChannel(message.channel);
  await message.delete();
}

// ========== إعدادات السيرفر ==========
async function setServerName(message, name) {
  if (!await isAdmin(message.member)) {
    await message.reply('❌ ليس لديك صلاحية استخدام هذا الأمر!');
    return;
  }

  if (!name) {
    await message.reply('❌ يرجى إدخال اسم السيرفر!\nمثال: `!setservername سيرفر عراق بابلون`');
    return;
  }

  CONFIG.serverName = name;
  await message.reply(`✅ تم تغيير اسم السيرفر إلى: **${name}**`);
}

async function setWelcomeMessage(message, welcomeText) {
  if (!await isAdmin(message.member)) {
    await message.reply('❌ ليس لديك صلاحية استخدام هذا الأمر!');
    return;
  }

  if (!welcomeText) {
    await message.reply('❌ يرجى إدخال رسالة الترحيب!\nمثال: `!setwelcome مرحباً بك في سيرفرنا`');
    return;
  }

  CONFIG.welcomeMessage = welcomeText;
  await message.reply(`✅ تم تغيير رسالة الترحيب إلى:\n**${welcomeText}**`);
}

async function setVerifyChannel(message, channelId) {
  if (!await isAdmin(message.member)) {
    await message.reply('❌ ليس لديك صلاحية استخدام هذا الأمر!');
    return;
  }

  if (!channelId) {
    await message.reply('❌ يرجى تحديد آيدي القناة!\nمثال: `!setverifychannel 123456789`');
    return;
  }

  const channel = message.guild.channels.cache.get(channelId);
  if (!channel) {
    await message.reply('❌ لم يتم العثور على القناة!');
    return;
  }

  CONFIG.genderQuestionChannelId = channelId;
  await message.reply(`✅ تم تعيين قناة التحقق إلى: <#${channelId}>`);
}

async function showServerStats(message) {
  const guild = message.guild;
  const totalMembers = guild.memberCount;
  const onlineMembers = guild.members.cache.filter(m => m.presence?.status === 'online').size;
  const textChannels = guild.channels.cache.filter(c => c.type === ChannelType.GuildText).size;
  const voiceChannels = guild.channels.cache.filter(c => c.type === ChannelType.GuildVoice).size;
  const roles = guild.roles.cache.size;

  const statsEmbed = new EmbedBuilder()
    .setTitle(`📊 إحصائيات ${CONFIG.serverName}`)
    .setColor('Blue')
    .addFields(
      { name: '👥 إجمالي الأعضاء', value: `${totalMembers}`, inline: true },
      { name: '🟢 متصل الآن', value: `${onlineMembers}`, inline: true },
      { name: '📝 قنوات نصية', value: `${textChannels}`, inline: true },
      { name: '🔊 قنوات صوتية', value: `${voiceChannels}`, inline: true },
      { name: '🎭 الرتب', value: `${roles}`, inline: true },
      { name: '📅 تم الإنشاء', value: guild.createdAt.toLocaleDateString('ar-EG'), inline: true }
    )
    .setTimestamp();

  await message.reply({ embeds: [statsEmbed] });
}

// ========== الأدوار ==========
async function setAdminRole(message, roleId) {
  if (!roleId) {
    await message.reply('❌ يرجى تحديد آيدي الرتبة!\nمثال: `!setadminrole 123456789`');
    return;
  }

  CONFIG.adminRoleId = roleId;
  await message.reply(`✅ تم تعيين رتبة الأدمن: <@&${roleId}>`);
}

async function setBoyRole(message, roleId) {
  if (!roleId) {
    await message.reply('❌ يرجى تحديد آيدي الرتبة!\nمثال: `!setboyrole 123456789`');
    return;
  }

  CONFIG.boyRoleId = roleId;
  await message.reply(`✅ تم تعيين رتبة الولد: <@&${roleId}>`);
}

async function setGirlRole(message, roleId) {
  if (!roleId) {
    await message.reply('❌ يرجى تحديد آيدي الرتبة!\nمثال: `!setgirlrole 123456789`');
    return;
  }

  CONFIG.girlRoleId = roleId;
  await message.reply(`✅ تم تعيين رتبة البنت: <@&${roleId}>`);
}

// ========== الحماية ==========
async function protectRole(message, roleId) {
  if (!roleId) {
    await message.reply('❌ يرجى تحديد آيدي الرتبة!\nمثال: `!protectrole 123456789`');
    return;
  }

  if (!CONFIG.protectedRoles.includes(roleId)) {
    CONFIG.protectedRoles.push(roleId);
  }

  await message.reply(`✅ تم حماية الرتبة: <@&${roleId}>`);
}

async function protectChannel(message, channelId) {
  if (!channelId) {
    await message.reply('❌ يرجى تحديد آيدي القناة!\nمثال: `!protectchannel 123456789`');
    return;
  }

  if (!CONFIG.protectedChannels.includes(channelId)) {
    CONFIG.protectedChannels.push(channelId);
  }

  await message.reply(`✅ تم حماية القناة: <#${channelId}>`);
}

// ========== قفل/فتح القنوات ==========
async function lockChannel(message) {
  const channel = message.channel;

  await channel.permissionOverwrites.edit(message.guild.id, {
    SendMessages: false,
  });

  await message.reply('🔒 تم قفل القناة!');
}

async function unlockChannel(message) {
  const channel = message.channel;

  await channel.permissionOverwrites.edit(message.guild.id, {
    SendMessages: true,
  });

  await message.reply('🔓 تم فتح القناة!');
}

// ========== مسح الرسائل ==========
async function clearMessages(message, amount) {
  if (amount > 100) {
    await message.reply('❌ لا يمكنك حذف أكثر من 100 رسالة في المرة الواحدة!');
    return;
  }

  const deleted = await message.channel.bulkDelete(amount, true);
  await message.reply(`🗑️ تم حذف ${deleted.size} رسالة!`).then(msg => {
    setTimeout(() => msg.delete(), 3000);
  });
}

// ========== أوامر الإشراف ==========
async function kickMember(message, args) {
  const user = message.mentions.members.first() || await message.guild.members.fetch(args[0]).catch(() => {});
  const reason = args.slice(1).join(' ') || 'بدون سبب';

  if (!user) {
    await message.reply('❌ يرجى تحديد مستخدم!\nمثال: `!kick @user سبام`');
    return;
  }

  if (!message.member.permissions.has(PermissionsBitField.Flags.KickMembers)) {
    await message.reply('❌ ليس لديك صلاحية لطرد المستخدمين!');
    return;
  }

  try {
    await user.kick(reason);
    await message.reply(`✅ تم طرد ${user.user.tag}!\nالسبب: ${reason}`);
  } catch (error) {
    await message.reply('❌ لا يمكن طرد هذا المستخدم!');
  }
}

async function banMember(message, args) {
  const user = message.mentions.members.first() || await message.guild.members.fetch(args[0]).catch(() => {});
  const reason = args.slice(1).join(' ') || 'بدون سبب';

  if (!user) {
    await message.reply('❌ يرجى تحديد مستخدم!\nمثال: `!ban @user سبام`');
    return;
  }

  if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
    await message.reply('❌ ليس لديك صلاحية حظر المستخدمين!');
    return;
  }

  try {
    await user.ban({ reason });
    await message.reply(`✅ تم حظر ${user.user.tag}!\nالسبب: ${reason}`);
  } catch (error) {
    await message.reply('❌ لا يمكن حظر هذا المستخدم!');
  }
}

async function unbanMember(message, args) {
  const userId = args[0];

  if (!userId) {
    await message.reply('❌ يرجى تحديد آيدي المستخدم!\nمثال: `!unban 123456789`');
    return;
  }

  if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
    await message.reply('❌ ليس لديك صلاحية إلغاء الحظر!');
    return;
  }

  try {
    const user = await client.users.fetch(userId);
    await message.guild.members.unban(user);
    await message.reply(`✅ تم إلغاء حظر ${user.tag}!`);
  } catch (error) {
    await message.reply('❌ لا يمكن إلغاء حظر هذا المستخدم!');
  }
}

async function muteMember(message, args) {
  const user = message.mentions.members.first() || await message.guild.members.fetch(args[0]).catch(() => {});

  if (!user) {
    await message.reply('❌ يرجى تحديد مستخدم!\nمثال: `!mute @user`');
    return;
  }

  if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) {
    await message.reply('❌ ليس لديك صلاحية كتم المستخدمين!');
    return;
  }

  let muteRole = message.guild.roles.cache.find(r => r.name === 'Muted');

  if (!muteRole) {
    muteRole = await message.guild.roles.create({
      name: 'Muted',
      color: 'Grey',
    });

    message.guild.channels.cache.forEach(channel => {
      channel.permissionOverwrites.create(muteRole, {
        SendMessages: false,
        Speak: false,
      });
    });
  }

  try {
    await user.roles.add(muteRole);
    await message.reply(`✅ تم كتم ${user.user.tag}!`);
  } catch (error) {
    await message.reply('❌ لا يمكن كتم هذا المستخدم!');
  }
}

async function unmuteMember(message, args) {
  const user = message.mentions.members.first() || await message.guild.members.fetch(args[0]).catch(() => {});

  if (!user) {
    await message.reply('❌ يرجى تحديد مستخدم!\nمثال: `!unmute @user`');
    return;
  }

  if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) {
    await message.reply('❌ ليس لديك صلاحية إلغاء الكتم!');
    return;
  }

  const muteRole = message.guild.roles.cache.find(r => r.name === 'Muted');

  if (!muteRole) {
    await message.reply('❌ لم يتم العثور على رتبة الكتم!');
    return;
  }

  try {
    await user.roles.remove(muteRole);
    await message.reply(`✅ تم إلغاء كتم ${user.user.tag}!`);
  } catch (error) {
    await message.reply('❌ لا يمكن إلغاء كتم هذا المستخدم!');
  }
}

// ========== وظائف مساعدة ==========
async function isAdmin(member) {
  if (!member) return false;

  //检查用户是否是服务器所有者
  if (member.id === member.guild.ownerId) return true;

  //检查是否有管理员权限
  if (member.permissions.has(PermissionsBitField.Flags.Administrator)) return true;

  //检查是否有管理员角色
  if (CONFIG.adminRoleId) {
    if (member.roles.cache.has(CONFIG.adminRoleId)) return true;
  }

  return false;
}

function isAdminRole(role) {
  if (!role) return false;

  if (CONFIG.adminRoleId && role.id === CONFIG.adminRoleId) return true;

  if (role.name === 'Admin Bot') return true;

  if (role.permissions.has(PermissionsBitField.Flags.Administrator)) return true;

  return false;
}

function isImportantChannel(channel) {
  if (!channel) return false;

  //重要频道名称
  const importantNames = ['welcome', 'rules', 'announcements', 'bot-logs', 'verify', 'tickets', 'general'];

  return importantNames.includes(channel.name.toLowerCase());
}

// ========== 登录 ==========
const TOKEN = process.env.DISCORD_TOKEN || 'YOUR_BOT_TOKEN_HERE';

if (TOKEN === 'YOUR_BOT_TOKEN_HERE') {
  console.log('⚠️ 请在 .env 文件中设置 DISCORD_TOKEN');
  console.log('   或者直接修改 bot.js 中的 TOKEN 变量');
} else {
  client.login(TOKEN);
}
